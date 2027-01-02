import { GuestFileRow, type GuestFile } from '../deckFiles/guest/GuestFileRow';
import { GuestLanguageContext } from '../guest/language/GuestLanguageContext';

// File rows on the dark guest page, in the panel the design draws them in, for a phone whose words are in `language`.
export function GuestFileRowsHarness({
  files,
  code = '482913',
  language = null,
}: {
  files: GuestFile[];
  code?: string;
  language?: string | null;
}) {
  return (
    <GuestLanguageContext.Provider value={language}>
      <div className="min-h-dvh bg-[#0b1020] p-3 text-white">
        <div className="flex flex-col gap-[9px] rounded-xl bg-white/10 p-3">
          {files.map((file) => (
            <GuestFileRow key={file.id} file={file} code={code} />
          ))}
        </div>
      </div>
    </GuestLanguageContext.Provider>
  );
}
