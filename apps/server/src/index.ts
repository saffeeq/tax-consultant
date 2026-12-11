import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createMailer } from "./mailer.js";
import { MysqlStore } from "./mysqlStore.js";

const config = loadConfig();
const app = createApp({
  store: MysqlStore.fromUrl(config.databaseUrl),
  mailer: createMailer(config.smtp),
  jwtSecret: config.jwtSecret,
  publicUrl: config.publicUrl,
  adminEmails: config.adminEmails,
  allowedOrigins: config.allowedOrigins,
});

app.listen(config.port, () => console.log(`Tax Consultant server listening on port ${config.port}`));
