// Netlify Function serving the whole CRM API (/api/*); the pages themselves are the static build in dist/.
import { netlifyApi } from '../../server/netlify.ts';

const api = netlifyApi();

export default (req: Request, context: { ip: string }) => api(req, { ip: context.ip, loopback: false });

export const config = { path: '/api/*' };
