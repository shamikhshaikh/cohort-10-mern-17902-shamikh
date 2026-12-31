import app from './app.js';
import logger from './config/logger.js';

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  logger.fatal('PORT must be an integer between 1 and 65535');
  process.exitCode = 1;
} else {
  app.listen(port, (error) => {
    if (error) {
      logger.fatal({ port, code: error.code }, 'Failed to start Notes API');
      process.exitCode = 1;
      return;
    }

    logger.info({ port }, 'Notes API listening');
  });
}
