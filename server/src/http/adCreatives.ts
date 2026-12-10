import fastifyStatic from "@fastify/static";
import {
  AD_CREATIVE_ID,
  AD_ERRORS,
  AD_FACES,
  AD_MAX_CREATIVE_BYTES,
  creativeUploadQuerySchema,
  type AdSlotKind,
} from "@taxiworld/shared";
import type { FastifyError, FastifyInstance, FastifyReply } from "fastify";
import type { AdCreativeRepository } from "../ads/creatives.ts";
import { pngDimensions } from "../ads/png.ts";
import { advertiserOf, type AdGuards } from "./adAuth.ts";

const PNG_EXTENSION = ".png";
const WEBP_EXTENSION = ".webp";
const PNG_MIME = "image/png";
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const PUBLIC_CREATIVE_MAX_AGE_SECONDS = 300;
const CREATIVE_HEADERS = {
  "x-content-type-options": "nosniff",
  "content-security-policy": "default-src 'none'; sandbox",
} as const;
const UPLOAD_RATE_LIMIT = { max: 30, timeWindow: "1 hour" };

interface CreativeParams {
  Params: { file: string };
}

interface CreativePreviewParams {
  Params: { id: string };
}

function isShippedCreativeFile(pathName: string): boolean {
  const file = pathName.replace(/^\//, "");
  return (
    file.endsWith(WEBP_EXTENSION) && AD_CREATIVE_ID.test(file.slice(0, -WEBP_EXTENSION.length))
  );
}

function wrongSizeMessage(kind: AdSlotKind): string {
  const [width, height] = AD_FACES[kind].pixels;
  return AD_ERRORS.wrongSize
    .replace("{width}", String(width))
    .replace("{height}", String(height))
    .replace("{kind}", kind);
}

function notFound(reply: FastifyReply) {
  return reply.code(404).send({ error: "notFound" });
}

function uploadError(error: FastifyError, reply: FastifyReply) {
  if (error.code === "FST_ERR_CTP_BODY_TOO_LARGE") {
    return reply.code(413).send({ error: AD_ERRORS.tooLarge });
  }
  if (error.code === "FST_ERR_CTP_INVALID_MEDIA_TYPE") {
    return reply.code(415).send({ error: AD_ERRORS.notPng });
  }
  return reply.send(error);
}

export async function registerAdCreativeRoutes(
  app: FastifyInstance,
  options: {
    directory: string;
    creatives: AdCreativeRepository;
    guards?: AdGuards;
    paidAds?: boolean;
  },
): Promise<void> {
  const { creatives, guards } = options;

  await app.register(
    async (scope) => {
      await scope.register(fastifyStatic, {
        root: options.directory,
        prefix: "/",
        decorateReply: false,
        wildcard: false,
        maxAge: ONE_DAY_MS,
        immutable: false,
        allowedPath: isShippedCreativeFile,
        setHeaders: (reply) => reply.headers(CREATIVE_HEADERS),
      });
      scope.setNotFoundHandler((_request, reply) => notFound(reply));
      if (options.paidAds === false) return;

      scope.get<CreativeParams>("/:file", async (request, reply) => {
        const { file } = request.params;
        const image = file.endsWith(PNG_EXTENSION)
          ? await creatives.approvedImage(file.slice(0, -PNG_EXTENSION.length))
          : null;
        if (!image) return notFound(reply);
        return reply
          .headers(CREATIVE_HEADERS)
          .header("cache-control", `public, max-age=${PUBLIC_CREATIVE_MAX_AGE_SECONDS}`)
          .type(PNG_MIME)
          .send(image);
      });

      scope.get<CreativePreviewParams>(
        "/:id/preview",
        { preHandler: guards!.advertiser },
        async (request, reply) => {
          const session = advertiserOf(request);
          const found = await creatives.image(request.params.id);
          const visible =
            found !== null && (found.advertiserId === session.advertiserId || session.admin);
          if (!found || !visible) {
            return reply.code(404).send({ error: AD_ERRORS.notFound });
          }
          return reply
            .headers(CREATIVE_HEADERS)
            .header("cache-control", "private, no-store")
            .type(PNG_MIME)
            .send(found.image);
        },
      );

      scope.get("/", { preHandler: guards!.advertiser }, async (request) =>
        creatives.listForAdvertiser(advertiserOf(request).advertiserId),
      );

      scope.removeAllContentTypeParsers();
      scope.addContentTypeParser(PNG_MIME, { parseAs: "buffer" }, (_request, body, done) => {
        done(null, body);
      });
      scope.setErrorHandler((error: FastifyError, _request, reply) => uploadError(error, reply));

      scope.post(
        "/",
        {
          onRequest: guards!.advertiser,
          config: { rateLimit: UPLOAD_RATE_LIMIT },
          bodyLimit: AD_MAX_CREATIVE_BYTES,
        },
        async (request, reply) => {
          const query = creativeUploadQuerySchema.safeParse(request.query);
          if (!query.success) {
            return reply.code(400).send({ error: query.error.issues[0]!.message });
          }
          if (!Buffer.isBuffer(request.body)) {
            return reply.code(415).send({ error: AD_ERRORS.notPng });
          }
          const dimensions = pngDimensions(request.body);
          if (!dimensions) return reply.code(400).send({ error: AD_ERRORS.notPng });

          const { kind, name } = query.data;
          const [width, height] = AD_FACES[kind].pixels;
          if (dimensions.width !== width || dimensions.height !== height) {
            return reply.code(400).send({ error: wrongSizeMessage(kind) });
          }

          const created = await creatives.create({
            advertiserId: advertiserOf(request).advertiserId,
            kind,
            name,
            image: request.body,
          });
          return reply.code(201).send(created);
        },
      );
    },
    { prefix: "/api/ads/creatives" },
  );
}
