import { AD_CREATIVE_ID } from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const PNG_EXTENSION = ".png";

export async function adCreativeRoutes(
  app: FastifyInstance,
  options: { directory: string },
): Promise<void> {
  app.get("/api/ads/creatives/:file", async (request, reply) => {
    const { file } = request.params as { file: string };
    const id = file.endsWith(PNG_EXTENSION) ? file.slice(0, -PNG_EXTENSION.length) : null;
    if (id === null || !AD_CREATIVE_ID.test(id)) {
      return reply.code(404).send({ error: "notFound" });
    }
    let bytes: Buffer;
    try {
      bytes = await readFile(join(options.directory, `${id}${PNG_EXTENSION}`));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return reply.code(404).send({ error: "notFound" });
      }
      throw error;
    }
    return reply.type("image/png").header("cache-control", "public, max-age=86400").send(bytes);
  });
}
