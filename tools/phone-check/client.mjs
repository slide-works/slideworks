// How the phone check talks to the app it started: the proxy sign-in header for the person, the app's own Origin on
// writes, and the MCP tools an agent would use. Made-up people and example.test addresses only.

export const EMAIL_HEADER = 'X-Phone-Check-Email';
export const NAME_HEADER = 'X-Phone-Check-Name';

export const PEOPLE = {
  presenter: {
    email: 'alexandria.featherstonehaugh-winterbottom@example.test',
    name: 'Alexandria Featherstonehaugh-Winterbottom',
  },
  second: {
    email: 'bartholomew.vanderschoonhoven-macallister@northwindharbourfulfilment.example.test',
    name: 'Bartholomew Vanderschoonhoven-Macallister',
  },
  third: {
    email: 'maximiliana.oyelaran-kristjansdottir@example.test',
    name: 'Maximiliana Oyelaran-Kristjansdottir',
  },
  fourth: {
    email: 'konstantinpapadimitriouwithaverylongunbrokenmailboxname@example.test',
    name: 'Konstantin Papadimitriou',
  },
};

export const headersOf = (person) => ({
  [EMAIL_HEADER]: person.email,
  [NAME_HEADER]: person.name,
});

export function client(base) {
  // The app signs a person in on a page request that carries the proxy's header; its API then takes that cookie only.
  const sessions = new Map();
  async function cookieOf(person) {
    if (!sessions.has(person.email)) {
      const response = await fetch(`${base}/signin`, { headers: headersOf(person) });
      const cookie = response.headers
        .getSetCookie()
        .map((line) => line.split(';')[0])
        .join('; ');
      if (!cookie) throw new Error(`sign in ${person.email}: ${response.status}, no cookie`);
      sessions.set(person.email, cookie);
    }
    return sessions.get(person.email);
  }

  async function send(person, method, path, body, headers = {}) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...headersOf(person),
        ...(path.startsWith('/api/') ? { Cookie: await cookieOf(person) } : {}),
        Origin: base,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    if (!response.ok)
      throw new Error(`${method} ${path}: ${response.status} ${text.slice(0, 500)}`);
    return text;
  }

  return {
    base,
    api: async (person, method, path, body) => {
      const text = await send(person, method, path, body);
      return text ? JSON.parse(text) : null;
    },
    // One MCP tool call. The endpoint keeps no session, so there is no handshake.
    async mcp(person, name, args) {
      const text = await send(
        person,
        'POST',
        '/mcp',
        { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
        { accept: 'application/json, text/event-stream' },
      );
      const data = text.split('\n').find((line) => line.startsWith('data:'));
      const message = JSON.parse(data ? data.slice(5) : text);
      const result = message.result;
      const said = result?.content?.map((block) => block.text ?? '').join('') ?? '';
      if (message.error || result.isError) {
        throw new Error(`${name}: ${message.error?.message ?? said}`.slice(0, 800));
      }
      if (result.structuredContent) return result.structuredContent;
      try {
        return JSON.parse(said);
      } catch {
        return said;
      }
    },
  };
}
