// Once a day on Netlify: a full backup into Netlify Blobs (last 14 kept) and log lines older than a year removed.
import { netlifyApi } from '../../server/netlify.ts';

export default async () => {
  await netlifyApi().daily();
};

export const config = { schedule: '@daily' };
