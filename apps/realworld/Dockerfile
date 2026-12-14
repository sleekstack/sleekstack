# Conduit as one image: built in the workspace by `sleekstack build`, run as `node dist/server/index.js`, which serves
# the pages, the API and the job worker in one process. Build it from the repository root:
#   docker build -f apps/realworld/Dockerfile --build-arg PUBLIC_CONDUIT_URL=https://conduit.example -t conduit .
#   docker run -p 127.0.0.1:3000:3000 -e CONDUIT_SECRET=... -v conduit-data:/data conduit
# Point the HTTPS reverse proxy at port 3000.
FROM node:24-slim AS build
# The build argument sets the default for Mail, Metadata and the browser.
ARG PUBLIC_CONDUIT_URL=http://localhost:3000
ENV PUBLIC_CONDUIT_URL=$PUBLIC_CONDUIT_URL
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm turbo run build --filter=realworld
# The image gets only the app's production dependencies (pnpm deploy) and its build.
RUN pnpm --filter realworld deploy --prod --legacy /prod && cp -r apps/realworld/dist /prod/dist

FROM node:24-slim
# To move this image, set SLEEK_RUNTIME_PUBLIC=PUBLIC_CONDUIT_URL and PUBLIC_CONDUIT_URL on web and Worker.
# Set SLEEK_PUBLIC_ORIGIN to the same origin, or clear the pin for direct HTTP.
ARG PUBLIC_CONDUIT_URL
ENV NODE_ENV=production PORT=3000 PUBLIC_CONDUIT_URL=${PUBLIC_CONDUIT_URL:-http://localhost:3000} \
    SLEEK_PUBLIC_ORIGIN=$PUBLIC_CONDUIT_URL \
    CONDUIT_DB=/data/conduit.db CONDUIT_UPLOADS=/data/uploads
COPY --from=build /prod /app
# The log mailer writes previews relative to /app.
RUN mkdir /data && chown node:node /data && ln -s /data /app/data
USER node
WORKDIR /app
VOLUME /data
EXPOSE 3000
# The first request also starts the job worker and the schedules.
HEALTHCHECK CMD node -e "fetch('http://localhost:' + process.env.PORT + '/healthz').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
CMD ["node", "dist/server/index.js"]
