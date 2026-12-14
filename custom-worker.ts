
// @ts-ignore OpenNext generates this file during the build
import { default as handler } from "./.open-next/worker.js";

import { monitorSignalOutcomes } from "./src/services/signals/outcome-monitor";

export default {
  fetch: handler.fetch,

  async scheduled(
    controller: ScheduledController,
    env: CloudflareEnv,
    ctx: ExecutionContext
  ) {
    console.log(
      "[WHITE AI] Signal outcome monitor started:",
      controller.cron
    );

    try {
      const result = await monitorSignalOutcomes(env.DB);

      console.log(
        "[WHITE AI] Signal outcome monitor completed:",
        JSON.stringify(result)
      );
    } catch (error) {
      console.error(
        "[WHITE AI] Signal outcome monitor failed:",
        error
      );

      throw error;
    }
  },
} satisfies ExportedHandler<CloudflareEnv>;

// Preserve OpenNext's Durable Object exports
// @ts-ignore OpenNext generates these exports during the build
export {
  DOQueueHandler,
  DOShardedTagCache,
} from "./.open-next/worker.js";
