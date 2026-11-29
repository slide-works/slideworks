import { Toast } from '../components/Toast';
import { useToast } from '../components/useToast';

// Component tests only: useToast with a button per message, and the Toast it drives.
export function ToastProbe({ messages }: { messages: string[] }) {
  const { message, toast } = useToast();
  return (
    <>
      {messages.map((text) => (
        <button key={text} type="button" onClick={() => toast(text)}>
          Say {text}
        </button>
      ))}
      <Toast message={message} />
    </>
  );
}
