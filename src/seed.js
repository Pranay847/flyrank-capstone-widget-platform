import { TenantRepository } from "./repositories/tenant-repository.js";
import { WidgetRepository } from "./repositories/widget-repository.js";

export function seedDemo(db, config) {
  const tenants = new TenantRepository(db);
  const widgets = new WidgetRepository(db);
  const tenantA = tenants.upsert("tenant_a", "Demo Acme", config.tenantAToken);
  const tenantB = tenants.upsert("tenant_b", "Demo Rival", config.tenantBToken);

  let widgetA = widgets.findOwned("wid_demo_contact", tenantA.id);
  if (!widgetA) {
    widgetA = widgets.create(tenantA.id, {
      id: "wid_demo_contact",
      name: "Website contact form",
      type: "contact",
      title: "Talk to our team",
      description: "Leave your details and we will follow up.",
      buttonText: "Send request",
      fields: ["name", "email", "message"],
      allowedOrigins: ["http://localhost:3000", "http://localhost:4000"],
      active: true
    });
  }

  let widgetB = widgets.findOwned("wid_demo_rival", tenantB.id);
  if (!widgetB) {
    widgetB = widgets.create(tenantB.id, {
      id: "wid_demo_rival",
      name: "Rival signup",
      type: "signup",
      title: "Join Rival",
      description: "Tenant isolation proof.",
      buttonText: "Join",
      fields: ["email"],
      allowedOrigins: ["http://localhost:4000"],
      active: true
    });
  }

  return { tenantA, tenantB, widgetA, widgetB };
}

