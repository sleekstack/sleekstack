import * as OtlpSerialization from '@effect/opentelemetry/OtlpSerialization'
import * as OtlpTracer from '@effect/opentelemetry/OtlpTracer'
import { FetchHttpClient } from '@effect/platform'
import { Config, Effect, Layer, Option } from 'effect'

/** The options of `tracing`. */
export interface TracingOptions {
  /** The `service.name` the spans are exported under. */
  readonly serviceName: string
  /** The OTLP/HTTP traces endpoint. Default the `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` variable. */
  readonly url?: Config.Config<string>
}

/**
 * Exports the app's spans (each request's, and every `Effect.withSpan` under it) as OTLP/HTTP JSON to the configured
 * endpoint, flushed when the Layer's scope closes. With no endpoint set it provides nothing, so tracing stays opt-in.
 */
export const tracing = (options: TracingOptions): Layer.Layer<never> =>
  Layer.unwrapEffect(
    Effect.map(
      Effect.orDie(Config.option(options.url ?? Config.string('OTEL_EXPORTER_OTLP_TRACES_ENDPOINT'))),
      Option.match({
        onNone: () => Layer.empty,
        onSome: (url) =>
          OtlpTracer.layer({ url, resource: { serviceName: options.serviceName } }).pipe(
            Layer.provide([FetchHttpClient.layer, OtlpSerialization.layerJson]),
          ),
      }),
    ),
  )
