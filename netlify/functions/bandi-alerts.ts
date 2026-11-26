// Every 15 minutes on Netlify: grant alerts whose day has come are emailed to the companies (from 8:00 Rome time).
import { netlifyApi } from '../../server/netlify.ts';

export default async () => {
  await netlifyApi().sendAlerts();
};

export const config = { schedule: '*/15 * * * *' };
