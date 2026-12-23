export const MESSAGE_KINDS = ['call', 'reply', 'async'] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];
export type Actor = { id: string; label: string; icon?: string };
export type Message = {
  from: string;
  to: string;
  text: string;
  kind?: MessageKind;
  highlight?: boolean;
};
export type SequenceData = { actors: Actor[]; messages: Message[] };
