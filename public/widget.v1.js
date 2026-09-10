(function () {
  "use strict";
  var script = document.currentScript;
  if (!script) return;
  var src = new URL(script.src);
  var widgetId = src.searchParams.get("id");
  if (!widgetId) return;
  var apiBase = src.origin;
  var host = document.createElement("div");
  host.setAttribute("data-flyrank-widget", widgetId);
  script.parentNode.insertBefore(host, script.nextSibling);
  var root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;

  fetch(apiBase + "/public/widgets/" + encodeURIComponent(widgetId) + "/config")
    .then(function (response) {
      if (!response.ok) throw new Error("Widget configuration unavailable");
      return response.json();
    })
    .then(function (config) {
      var style = document.createElement("style");
      style.textContent = ".card{font:14px/1.4 system-ui;padding:18px;border:1px solid #d6dce8;border-radius:14px;background:white;box-shadow:0 8px 24px #18243a14}.field{display:block;margin:10px 0}.field span{display:block;font-weight:650;margin-bottom:4px}input,textarea{box-sizing:border-box;width:100%;padding:9px;border:1px solid #aeb8c8;border-radius:8px}button{padding:9px 14px;border:0;border-radius:8px;background:#2856d8;color:white;font-weight:700;cursor:pointer}.hp{position:absolute;left:-10000px}.status{min-height:1.4em;margin-top:8px}";
      root.appendChild(style);
      var card = document.createElement("form");
      card.className = "card";
      var heading = document.createElement("h2");
      heading.textContent = config.title;
      card.appendChild(heading);
      var description = document.createElement("p");
      description.textContent = config.description;
      card.appendChild(description);
      config.fields.forEach(function (field) {
        var label = document.createElement("label");
        label.className = "field";
        var caption = document.createElement("span");
        caption.textContent = field[0].toUpperCase() + field.slice(1);
        var input = field === "message" ? document.createElement("textarea") : document.createElement("input");
        input.name = field;
        input.required = field === "email";
        if (field === "email") input.type = "email";
        label.appendChild(caption);
        label.appendChild(input);
        card.appendChild(label);
      });
      var honeypot = document.createElement("input");
      honeypot.name = "website";
      honeypot.tabIndex = -1;
      honeypot.autocomplete = "off";
      honeypot.className = "hp";
      honeypot.setAttribute("aria-hidden", "true");
      card.appendChild(honeypot);
      var button = document.createElement("button");
      button.type = "submit";
      button.textContent = config.buttonText;
      card.appendChild(button);
      var status = document.createElement("div");
      status.className = "status";
      status.setAttribute("role", "status");
      card.appendChild(status);
      root.appendChild(card);

      card.addEventListener("submit", function (event) {
        event.preventDefault();
        button.disabled = true;
        status.textContent = "Sending...";
        var payload = {};
        new FormData(card).forEach(function (value, key) { payload[key] = value; });
        fetch(config.submissionUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID()
          },
          body: JSON.stringify(payload)
        }).then(function (response) {
          if (!response.ok) throw new Error("Submission failed (" + response.status + ")");
          status.textContent = "Thanks — your request was received.";
          card.reset();
        }).catch(function (error) {
          status.textContent = error.message;
        }).finally(function () {
          button.disabled = false;
        });
      });
    })
    .catch(function (error) {
      root.textContent = error.message;
    });
})();

