import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ADMIN_SPEECH_TEST_IDS as IDS } from './testIds';
import type { AdminSpeechModelInput, SpeechModelFile, SpeechModelPurpose } from './types';

type FileDraft = {
  role: SpeechModelFile['role'];
  name: string;
  url: string;
  bytes: string;
  sha256: string;
};

const ROLES: SpeechModelFile['role'][] = ['encoder', 'decoder', 'joiner', 'tokens', 'vad'];

const blankFile = (): FileDraft => ({ role: 'encoder', name: '', url: '', bytes: '', sha256: '' });

// Language codes typed as "en, th": split on commas and spaces. The server checks them against the catalogue.
const codesOf = (text: string) => text.split(/[\s,]+/).filter((code) => code !== '');

// The Add a model form. It sends what was typed and leaves every check to the server, whose refusal is shown by the
// tab. A voice detector has no languages, so the field is not sent for one. The form clears when the model is added.
export function AddModelForm({
  busy,
  onAdd,
}: {
  busy: boolean;
  onAdd: (input: AdminSpeechModelInput) => Promise<boolean>;
}) {
  const [id, setId] = useState('');
  const [purpose, setPurpose] = useState<SpeechModelPurpose>('stt');
  const [engine, setEngine] = useState('sherpa-onnx');
  const [modelType, setModelType] = useState('');
  const [languages, setLanguages] = useState('');
  const [licence, setLicence] = useState('');
  const [files, setFiles] = useState<FileDraft[]>([blankFile()]);

  const addFileButton = useRef<HTMLButtonElement>(null);
  // Set by Remove; the effect focuses Add a file after the render that dropped the row. A new object each time.
  const [focusAddFile, setFocusAddFile] = useState<object | null>(null);
  useEffect(() => {
    if (focusAddFile) addFileButton.current?.focus();
  }, [focusAddFile]);

  const changeFile = (at: number, change: Partial<FileDraft>) =>
    setFiles((all) => all.map((file, i) => (i === at ? { ...file, ...change } : file)));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const added = await onAdd({
      id: id.trim(),
      purpose,
      engine: engine.trim(),
      modelType: modelType.trim(),
      languages: purpose === 'vad' ? [] : codesOf(languages),
      files: files.map((file) => ({
        role: file.role,
        name: file.name.trim(),
        url: file.url.trim(),
        bytes: Number(file.bytes),
        sha256: file.sha256.trim(),
      })),
      licence: licence.trim() === '' ? null : licence.trim(),
    });
    if (!added) return;
    setId('');
    setModelType('');
    setLanguages('');
    setLicence('');
    setFiles([blankFile()]);
  };

  return (
    <form
      data-testid={IDS.addForm}
      aria-label="Add a model"
      onSubmit={submit}
      className="panel grid gap-3 px-4 py-4"
    >
      <h3 className="text-meta font-semibold text-ink">Add a model</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-meta text-ink-muted">
          Model id
          <input
            data-testid={IDS.addId}
            className="field"
            value={id}
            onChange={(e) => setId(e.target.value)}
          />
        </label>
        <label className="grid gap-1 text-meta text-ink-muted">
          Purpose
          <select
            data-testid={IDS.addPurpose}
            className="field"
            value={purpose}
            onChange={(e) => setPurpose(e.target.value as SpeechModelPurpose)}
          >
            <option value="stt">Speech to text</option>
            <option value="vad">Voice detector</option>
          </select>
        </label>
        <label className="grid gap-1 text-meta text-ink-muted">
          Engine
          <input
            data-testid={IDS.addEngine}
            className="field"
            value={engine}
            onChange={(e) => setEngine(e.target.value)}
          />
        </label>
        <label className="grid gap-1 text-meta text-ink-muted">
          Model type
          <input
            data-testid={IDS.addModelType}
            className="field"
            value={modelType}
            placeholder="nemo_transducer"
            onChange={(e) => setModelType(e.target.value)}
          />
        </label>
        {purpose === 'stt' && (
          <label className="grid gap-1 text-meta text-ink-muted">
            Languages
            <input
              data-testid={IDS.addLanguages}
              className="field"
              value={languages}
              placeholder="en, th"
              onChange={(e) => setLanguages(e.target.value)}
            />
          </label>
        )}
        <label className="grid gap-1 text-meta text-ink-muted">
          Licence
          <input
            data-testid={IDS.addLicence}
            className="field"
            value={licence}
            onChange={(e) => setLicence(e.target.value)}
          />
        </label>
      </div>
      <fieldset data-testid={IDS.addFiles} className="grid gap-2">
        <legend className="text-meta font-medium text-ink-muted">Files</legend>
        {files.map((file, at) => (
          <div
            key={at}
            data-testid={IDS.addFile}
            className="grid gap-2 sm:grid-cols-[8rem_1fr_1fr_7rem_1fr_auto]"
          >
            <select
              aria-label={`Role of file ${at + 1}`}
              className="field"
              value={file.role}
              onChange={(e) => changeFile(at, { role: e.target.value as FileDraft['role'] })}
            >
              {ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
            <input
              aria-label={`Name of file ${at + 1}`}
              className="field"
              placeholder="File name"
              value={file.name}
              onChange={(e) => changeFile(at, { name: e.target.value })}
            />
            <input
              aria-label={`URL of file ${at + 1}`}
              className="field"
              placeholder="https://…"
              value={file.url}
              onChange={(e) => changeFile(at, { url: e.target.value })}
            />
            <input
              aria-label={`Size in bytes of file ${at + 1}`}
              className="field"
              inputMode="numeric"
              placeholder="Bytes"
              value={file.bytes}
              onChange={(e) => changeFile(at, { bytes: e.target.value })}
            />
            <input
              aria-label={`SHA-256 of file ${at + 1}`}
              className="field"
              placeholder="SHA-256"
              value={file.sha256}
              onChange={(e) => changeFile(at, { sha256: e.target.value })}
            />
            <button
              type="button"
              aria-label={`Remove file ${at + 1}`}
              disabled={files.length === 1}
              className="btn-ghost"
              onClick={() => {
                setFiles((all) => all.filter((_, i) => i !== at));
                // The focused button is deleted with its row; Add a file is the next stop.
                setFocusAddFile({});
              }}
            >
              Remove
            </button>
          </div>
        ))}
        <button
          ref={addFileButton}
          type="button"
          className="btn-ghost justify-self-start"
          onClick={() => setFiles((all) => [...all, blankFile()])}
        >
          Add a file
        </button>
      </fieldset>
      <button
        type="submit"
        data-testid={IDS.addSubmit}
        disabled={busy}
        className="btn-primary justify-self-start"
      >
        Add model
      </button>
    </form>
  );
}
