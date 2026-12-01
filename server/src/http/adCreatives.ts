import fastifyStatic from "@fastify/static";
import { AD_CREATIVE_ID } from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";

const PNG_EXTENSION = ".png";
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

function isCreativeFile(pathName: string): boolean {
  const file = pathName.replace(/^\//, "");
  return file.endsWith(PNG_EXTENSION) && AD_CREATIVE_ID.test(file.slice(0, -PNG_EXTENSION.length));
}

export async function registerAdCreativeRoutes(
  app: FastifyInstance,
  options: { directory: string },
): Promise<void> {
  await app.register(
    async (scope) => {
      await scope.register(fastifyStatic, {
        root: options.directory,
        prefix: "/",
        decorateReply: false,
        maxAge: ONE_DAY_MS,
        immutable: false,
        allowedPath: isCreativeFile,
      });
      scope.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: "notFound" }));
    },
    { prefix: "/api/ads/creatives" },
  );
}
