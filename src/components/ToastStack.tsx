export interface Toast {
  id: string;
  kind: 'info' | 'warning' | 'error';
  title: string;
  lines?: string[];
}

const TITLE: Record<Toast['kind'], string> = {
  info: '提示',
  warning: '注意',
  error: '操作被拒绝',
};

export default function ToastStack({ toasts }: { toasts: Toast[] }) {
  return (
    <div className="toast-wrap">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          <b>{t.title || TITLE[t.kind]}</b>
          {t.lines && t.lines.length > 0 && (
            <ul>
              {t.lines.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}
