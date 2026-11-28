/*
 * SaathiVoice Bedside Node: ESP32-WROOM-32 dual-I2S WebSocket bridge
 * ------------------------------------------------------------------
 *  I2S_NUM_0  RX  INMP441 MEMS mic      SCK=GPIO26  WS=GPIO25  SD=GPIO33  (L/R → GND)
 *  I2S_NUM_1  TX  MAX98357A Class-D amp BCLK=GPIO14 LRC=GPIO12 DIN=GPIO27 → 2" 4Ω 5W speaker
 *  GPIO0  (BOOT button)  push-to-talk: hold to stream, release to commit
 *  GPIO4  (to GND)       hardware SOS button
 *  GPIO2  (on-board LED) on while streaming / blinks on alerts
 *
 *  NOTE: GPIO12 is a strapping pin (MTDI, flash voltage). The MAX98357A LRC input is
 *  high-impedance, so boot is normally fine. If a board will not boot with the amp
 *  attached, move LRC to GPIO13 and change PIN_SPK_LRC.
 *
 *  Protocol (ws://<server>:4000/ws?role=esp32):
 *    → binary  : 16 kHz, 16-bit, mono, little-endian PCM frames while PTT is held
 *    → {"type":"commit"} on PTT release (server wraps PCM as WAV → Wispr Flow → NLU)
 *    → {"type":"sos"}    on SOS button
 *    ← {"type":"say","kind":"sos|page|confirm|info|call","text":"..."}  (logged to Serial)
 *    ← binary  : 16 kHz 16-bit mono PCM to play (alert chimes, future server TTS)
 *
 *  Toolchain: Arduino-ESP32 core 2.0.x (legacy driver/i2s.h API; core 3.x still builds
 *  it with a deprecation warning) + "WebSockets" by Markus Sattler (links2004) >= 2.4.
 */

#include <Arduino.h>
#include <WiFi.h>
#include <WebSocketsClient.h>
#include <driver/i2s.h>

// ---------- configuration ----------
static const char *WIFI_SSID = "YOUR_WIFI_SSID";
static const char *WIFI_PASS = "YOUR_WIFI_PASSWORD";
static const char *SERVER_HOST = "192.168.1.50"; // LAN IP of the machine running docker compose
static const uint16_t SERVER_PORT = 4000;
static const char *WS_PATH = "/ws?role=esp32";

static const int PIN_MIC_SCK = 26;
static const int PIN_MIC_WS = 25;
static const int PIN_MIC_SD = 33;
static const int PIN_SPK_BCLK = 14;
static const int PIN_SPK_LRC = 12;
static const int PIN_SPK_DIN = 27;
static const int PIN_PTT = 0;
static const int PIN_SOS = 4;
static const int PIN_LED = 2;

static const uint32_t SAMPLE_RATE = 16000;
static const size_t FRAME_SAMPLES = 512;           // 32 ms per WebSocket frame
static const uint32_t MAX_STREAM_MS = 15000;       // safety cap per utterance
static const int MIC_GAIN_SHIFT = 11;              // INMP441 24-bit in 32-bit slot → 16-bit with gain

WebSocketsClient ws;
static int32_t micRaw[FRAME_SAMPLES];
static int16_t micPcm[FRAME_SAMPLES];
static bool streaming = false;
static uint32_t streamStartedAt = 0;
static uint32_t lastSosAt = 0;

// ---------- I2S setup ----------
static void setupMic() {
  i2s_config_t cfg = {};
  cfg.mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_RX);
  cfg.sample_rate = SAMPLE_RATE;
  cfg.bits_per_sample = I2S_BITS_PER_SAMPLE_32BIT; // INMP441 outputs 24-bit left-justified in 32-bit slots
  cfg.channel_format = I2S_CHANNEL_FMT_ONLY_LEFT;  // L/R pin tied to GND
  cfg.communication_format = I2S_COMM_FORMAT_STAND_I2S;
  cfg.intr_alloc_flags = ESP_INTR_FLAG_LEVEL1;
  cfg.dma_buf_count = 6;
  cfg.dma_buf_len = 256;
  cfg.use_apll = false;

  i2s_pin_config_t pins = {};
  pins.mck_io_num = I2S_PIN_NO_CHANGE;
  pins.bck_io_num = PIN_MIC_SCK;
  pins.ws_io_num = PIN_MIC_WS;
  pins.data_out_num = I2S_PIN_NO_CHANGE;
  pins.data_in_num = PIN_MIC_SD;

  ESP_ERROR_CHECK(i2s_driver_install(I2S_NUM_0, &cfg, 0, nullptr));
  ESP_ERROR_CHECK(i2s_set_pin(I2S_NUM_0, &pins));
  i2s_zero_dma_buffer(I2S_NUM_0);
}

static void setupSpeaker() {
  i2s_config_t cfg = {};
  cfg.mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_TX);
  cfg.sample_rate = SAMPLE_RATE;
  cfg.bits_per_sample = I2S_BITS_PER_SAMPLE_16BIT;
  cfg.channel_format = I2S_CHANNEL_FMT_ONLY_LEFT; // MAX98357A SD pin floating = (L+R)/2 mono
  cfg.communication_format = I2S_COMM_FORMAT_STAND_I2S;
  cfg.intr_alloc_flags = ESP_INTR_FLAG_LEVEL1;
  cfg.dma_buf_count = 8;
  cfg.dma_buf_len = 512;
  cfg.use_apll = false;
  cfg.tx_desc_auto_clear = true; // silence instead of repeating the last buffer on underrun

  i2s_pin_config_t pins = {};
  pins.mck_io_num = I2S_PIN_NO_CHANGE;
  pins.bck_io_num = PIN_SPK_BCLK;
  pins.ws_io_num = PIN_SPK_LRC;
  pins.data_out_num = PIN_SPK_DIN;
  pins.data_in_num = I2S_PIN_NO_CHANGE;

  ESP_ERROR_CHECK(i2s_driver_install(I2S_NUM_1, &cfg, 0, nullptr));
  ESP_ERROR_CHECK(i2s_set_pin(I2S_NUM_1, &pins));
  i2s_zero_dma_buffer(I2S_NUM_1);
}

// ---------- audio I/O ----------
static void playPcm(const uint8_t *data, size_t len) {
  size_t written = 0;
  // Blocking write: playback is short (chimes). The mic is idle while we play, which is the hardware echo gate.
  i2s_write(I2S_NUM_1, data, len & ~((size_t)1), &written, pdMS_TO_TICKS(2000));
}

static void streamMicFrame() {
  size_t bytesRead = 0;
  if (i2s_read(I2S_NUM_0, micRaw, sizeof(micRaw), &bytesRead, pdMS_TO_TICKS(50)) != ESP_OK || bytesRead == 0) return;
  const size_t n = bytesRead / sizeof(int32_t);
  for (size_t i = 0; i < n; i++) {
    int32_t s = micRaw[i] >> MIC_GAIN_SHIFT;
    if (s > INT16_MAX) s = INT16_MAX;
    if (s < INT16_MIN) s = INT16_MIN;
    micPcm[i] = (int16_t)s;
  }
  ws.sendBIN((uint8_t *)micPcm, n * sizeof(int16_t));
}

// ---------- WebSocket ----------
static void onWsEvent(WStype_t type, uint8_t *payload, size_t length) {
  switch (type) {
    case WStype_CONNECTED:
      Serial.printf("[ws] connected to %s:%u%s\n", SERVER_HOST, SERVER_PORT, WS_PATH);
      digitalWrite(PIN_LED, LOW);
      break;
    case WStype_DISCONNECTED:
      Serial.println("[ws] disconnected, will retry");
      streaming = false;
      break;
    case WStype_TEXT:
      // {"type":"say",...} text goes to Serial so the demo can show what Saathi said.
      Serial.printf("[saathi] %.*s\n", (int)length, (const char *)payload);
      break;
    case WStype_BIN:
      if (!streaming) playPcm(payload, length);
      break;
    default:
      break;
  }
}

static void connectWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false); // modem sleep adds 100+ ms jitter to audio frames
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("[wifi] connecting");
  uint32_t start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 20000) {
    delay(300);
    Serial.print('.');
    digitalWrite(PIN_LED, !digitalRead(PIN_LED));
  }
  Serial.printf("\n[wifi] %s  ip=%s\n", WiFi.status() == WL_CONNECTED ? "ok" : "FAILED", WiFi.localIP().toString().c_str());
}

// ---------- Arduino ----------
void setup() {
  Serial.begin(115200);
  pinMode(PIN_PTT, INPUT_PULLUP);
  pinMode(PIN_SOS, INPUT_PULLUP);
  pinMode(PIN_LED, OUTPUT);

  setupMic();
  setupSpeaker();
  connectWifi();

  ws.begin(SERVER_HOST, SERVER_PORT, WS_PATH);
  ws.onEvent(onWsEvent);
  ws.setReconnectInterval(3000);
  ws.enableHeartbeat(15000, 3000, 2);
}

void loop() {
  ws.loop();
  if (WiFi.status() != WL_CONNECTED) {
    connectWifi();
    return;
  }

  // Hardware SOS. Debounced, at most one alert per 3 s.
  if (digitalRead(PIN_SOS) == LOW && millis() - lastSosAt > 3000) {
    lastSosAt = millis();
    ws.sendTXT("{\"type\":\"sos\"}");
    Serial.println("[sos] hardware SOS sent");
  }

  const bool pttHeld = digitalRead(PIN_PTT) == LOW;
  if (pttHeld && !streaming && ws.isConnected()) {
    streaming = true;
    streamStartedAt = millis();
    i2s_zero_dma_buffer(I2S_NUM_0);
    digitalWrite(PIN_LED, HIGH);
    Serial.println("[mic] streaming…");
  }

  if (streaming) {
    const bool timedOut = millis() - streamStartedAt > MAX_STREAM_MS;
    if (pttHeld && !timedOut) {
      streamMicFrame();
    } else {
      streaming = false;
      digitalWrite(PIN_LED, LOW);
      ws.sendTXT("{\"type\":\"commit\"}");
      Serial.printf("[mic] commit after %lu ms\n", (unsigned long)(millis() - streamStartedAt));
    }
  }
}
