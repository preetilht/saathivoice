import { api } from '../../hooks/useSaathiSocket';
import { LANG_LABEL, reminderText } from '../../i18n';
import type { CareTask, UiLang } from '../../types';
import { Icon } from '../ui/Icon';
import { CardHeader, EmptyState, Progress, hhmm } from '../ui/primitives';

function TaskRow({ task, by, lang }: { task: CareTask; by: string; lang: UiLang }) {
  const done = !!task.doneAt;
  const reminder = reminderText(task, lang);
  return (
    <li className="task" data-done={done}>
      <button className="task-check" onClick={() => void api.toggleTask(task.id, by)} aria-pressed={done} aria-label={`${done ? 'Mark not done' : 'Mark done'}: ${task.label}`}>
        {done && <Icon name="check" />}
      </button>
      <div className="grow">
        <div className="task-title">{task.label}</div>
        <div className="time">
          {task.time}
          {done && ` · done at ${hhmm(task.doneAt!)} by ${task.doneBy}`}
        </div>
      </div>
      {!done && (
        <button className="btn btn-quiet" title={`Saathi will say: ${reminder}`} onClick={() => void api.page(reminder, by)} aria-label={`Remind aloud: ${task.label}`}>
          <Icon name="volume" /> Remind
        </button>
      )}
    </li>
  );
}

export function CareChecklist({ tasks, by, lang, familyName }: { tasks: CareTask[]; by: string; lang: UiLang; familyName: string }) {
  const done = tasks.filter((t) => t.doneAt).length;
  const pending = tasks.filter((t) => !t.doneAt);
  return (
    <section className="card" aria-labelledby="care-title">
      <CardHeader icon="pill" id="care-title" title="Today's care" action={<span className="small muted">{done} of {tasks.length}</span>} />
      <div className="card-body stack">
        <Progress value={done} max={tasks.length} label="Care tasks completed today" />
        <p className="small muted">
          Tap to mark done. {familyName} sees it instantly. Remind makes Saathi say it aloud in {LANG_LABEL[lang]}.
        </p>
        {pending.length === 0 && <EmptyState icon="checkCircle">Everything for today is done.</EmptyState>}
        <ul className="list">
          {tasks.map((t) => (
            <TaskRow key={t.id} task={t} by={by} lang={lang} />
          ))}
        </ul>
      </div>
    </section>
  );
}
