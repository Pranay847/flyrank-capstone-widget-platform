export class DashboardService {
  constructor(submissions, jobs) {
    this.submissions = submissions;
    this.jobs = jobs;
  }

  list(tenantId, limit) {
    return this.submissions.listOwned(tenantId, limit);
  }

  stats(tenantId) {
    return this.submissions.stats(tenantId);
  }

  alerts(tenantId) {
    return this.jobs.listAlerts(tenantId);
  }
}

