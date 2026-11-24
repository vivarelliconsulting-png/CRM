// A new password for someone locked out when no administrator can log in:  npm run password -- locale Luca
// "locale" writes it into the office database; "online" prints the SQL to run on the Netlify database.
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword, validPassword, validUsername } from './core.ts';

const [where, username] = process.argv.slice(2);
if ((where !== 'locale' && where !== 'online') || !validUsername(username)) {
  console.error('Uso: npm run password -- locale|online NomeUtente');
  process.exit(1);
}

process.stderr.write(`Nuova password per ${username} (almeno 12 caratteri, non si vede mentre scrivi), poi Invio: `);
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
(rl as unknown as { _writeToOutput: () => void })._writeToOutput = () => {}; // no echo
rl.once('line', password => {
  rl.close();
  process.stderr.write('\n');
  if (!validPassword(password)) {
    console.error('La password deve avere almeno 12 caratteri: nulla è cambiato.');
    process.exit(1);
  }
  const pass = hashPassword(password);
  if (where === 'online') {
    // validUsername lets no quote through, so the name is safe inside the SQL.
    console.log(`UPDATE users SET pass = '${pass}' WHERE lower(username) = lower('${username}');`);
    console.log(`DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE lower(username) = lower('${username}'));`);
    console.log('DELETE FROM login_failures;');
    return;
  }
  const dataDir = path.resolve(process.env.CRM_DATA ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data'));
  const db = new DatabaseSync(path.join(dataDir, 'crm.sqlite'));
  db.exec('PRAGMA busy_timeout = 5000'); // the server may be running
  const user = db.prepare('SELECT id, username FROM users WHERE lower(username) = lower(?)').get(username) as { id: string; username: string } | undefined;
  if (!user) {
    console.error('Utente non trovato: nulla è cambiato.');
    process.exit(1);
  }
  db.exec('BEGIN IMMEDIATE');
  db.prepare('UPDATE users SET pass = ? WHERE id = ?').run(pass, user.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
  db.exec('DELETE FROM login_failures');
  db.prepare("INSERT INTO audit (at, username, action, collection, record_id, label) VALUES (?, ?, 'password reimpostata dal computer server', '', '', '')").run(Date.now(), user.username);
  db.exec('COMMIT');
  db.close();
  console.log(`Fatto: ${user.username} può entrare con la nuova password.`);
});
