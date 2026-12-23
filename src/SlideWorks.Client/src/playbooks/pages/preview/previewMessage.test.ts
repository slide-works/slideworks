import { describe, expect, it } from 'vitest';
import { previewMessage } from './previewMessage';

const page = { id: 'pg_K3m9QaV2xR8t', shortName: 'release-numbers' };

describe('previewMessage', () => {
  it('names a saved page and leaves the default template out', () => {
    expect(previewMessage({ page, templateRef: null, unsavedText: null })).toBe(
      'Use SlideWorks to preview the page "release-numbers" (pg_K3m9QaV2xR8t): call try_page and follow its steps.',
    );
  });

  it('names a chosen template', () => {
    expect(previewMessage({ page, templateRef: 'workshop', unsavedText: null })).toBe(
      'Use SlideWorks to preview the page "release-numbers" (pg_K3m9QaV2xR8t) on the template "workshop": call try_page and follow its steps.',
    );
  });

  it('carries the text of a saved page with unsaved edits', () => {
    expect(previewMessage({ page, templateRef: null, unsavedText: '## New\n- line' })).toBe(
      'Use SlideWorks to preview the page "release-numbers" (pg_K3m9QaV2xR8t): call try_page with the text below as text, and follow its steps.\n\nUse this text, which isn\'t saved yet:\n\n## New\n- line',
    );
  });

  it('asks for a new page that was never saved', () => {
    expect(previewMessage({ page: null, templateRef: 'tpl_Nw4kT8pQz2Lm', unsavedText: 'T' })).toBe(
      'Use SlideWorks to preview a new page on the template "tpl_Nw4kT8pQz2Lm": call try_page with the text below as text, and follow its steps.\n\nUse this text, which isn\'t saved yet:\n\nT',
    );
  });
});
