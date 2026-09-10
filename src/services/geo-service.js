async function requestJson(url, fetchImpl) {
  const response = await fetchImpl(url, {
    headers: { "User-Agent": "FlyRankCapstone/1.0" },
    signal: AbortSignal.timeout(1000)
  });
  if (!response.ok) throw new Error("Geo provider returned " + response.status);
  return response.json();
}

function provider(mode, name, liveCall) {
  return async (ip) => {
    if (mode === "down") throw new Error(name + " unavailable");
    if (mode === "mock") {
      return { country: name === "provider-a" ? "United States" : "Canada", city: name === "provider-a" ? "Chicago" : "Toronto", provider: name };
    }
    return liveCall(ip);
  };
}

export class GeoService {
  constructor(config, fetchImpl = fetch, providers = null) {
    this.providers = providers ?? [
      provider(config.geoProviderAMode, "provider-a", async (ip) => {
        const data = await requestJson("http://ip-api.com/json/" + encodeURIComponent(ip) + "?fields=status,country,city", fetchImpl);
        if (data.status !== "success") throw new Error("Provider A lookup failed");
        return { country: data.country, city: data.city, provider: "provider-a" };
      }),
      provider(config.geoProviderBMode, "provider-b", async (ip) => {
        const data = await requestJson("https://ipapi.co/" + encodeURIComponent(ip) + "/json/", fetchImpl);
        if (data.error) throw new Error("Provider B lookup failed");
        return { country: data.country_name, city: data.city, provider: "provider-b" };
      })
    ];
  }

  async locate(ip) {
    for (const lookup of this.providers) {
      try {
        const result = await lookup(ip);
        if (result?.country || result?.city) return result;
      } catch (error) {
        console.warn("geo_provider_failed", error.message);
      }
    }
    return null;
  }
}

