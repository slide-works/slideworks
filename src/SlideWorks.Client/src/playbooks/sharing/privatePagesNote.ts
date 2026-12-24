// What people on the list miss when the playbook uses the owner's private pages (D7).
export function privatePagesNote(names: readonly string[]): string {
  const one = names.length === 1;
  const listed = one ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return (
    `This playbook uses ${names.length} private ${one ? 'page' : 'pages'}, ${listed}. ` +
    `People and teams below who can't open ${one ? 'it' : 'them'} get the playbook without ` +
    `${one ? 'that part' : 'those parts'}. To include ${one ? 'it, share the page' : 'them, share the pages'} with them.`
  );
}
