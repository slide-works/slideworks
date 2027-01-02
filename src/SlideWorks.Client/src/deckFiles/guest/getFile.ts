// The two ways a guest's phone gets a file (C11). A browser follows a link to the file itself; the app can't, so it asks
// for an address that works without the phone's cookie and goes there.
import { api } from '../../api/client';
import { languagePath } from '../../guest/language/GuestLanguageContext';

const fileOf = (code: string, fileId: string, language: string | null) =>
  `${languagePath(language)}/api/join/${encodeURIComponent(code)}/files/${encodeURIComponent(fileId)}`;

// Where a browser's Get goes.
export const fileContentPath = (code: string, fileId: string, language: string | null) =>
  `${fileOf(code, fileId, language)}/content`;

// A path on the same origin that gives the file for 10 minutes. Throws ApiError: 404 file_not_found or no_session.
export async function getFile(
  code: string,
  fileId: string,
  language: string | null,
): Promise<string> {
  const { url } = await api.post<{ url: string }>(`${fileOf(code, fileId, language)}/link`);
  return url;
}
