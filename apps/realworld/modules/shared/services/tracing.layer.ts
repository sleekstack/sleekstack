import { tracing } from '@sleekstack/observability'

/** The request spans, exported over OTLP when `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` is set; nothing otherwise. */
export default tracing({ serviceName: 'conduit' })
