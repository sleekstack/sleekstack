import { jobsLayer } from '@sleekstack/jobs'

/** The job queue, in the app's database, with polling and Schedules controlled by SLEEK_JOBS_WORKER. */
export default jobsLayer()
