export class NotificationService {
  constructor(mode = "console") {
    this.mode = mode;
  }

  async send(payload) {
    if (this.mode === "fail") {
      throw new Error("Simulated notification outage");
    }
    console.log("lead_notification", JSON.stringify({
      submissionId: payload.submissionId,
      widgetId: payload.widgetId
    }));
  }
}

