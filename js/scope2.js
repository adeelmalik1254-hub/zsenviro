// ZSEnviro: one Scope 2 purchase is recorded twice, location-based and market-based (pure logic)
export const isMarketFactor = (f) => f?.scope === 2 && /market/i.test(f.scope2_method ?? '');
export const isLocationFactor = (f) => f?.scope === 2 && !isMarketFactor(f);

// the market factor to use when the client has no contract or certificate
export function defaultMarket(factors, loc) {
  const market = factors.filter((f) => isMarketFactor(f) && f.unit === loc.unit);
  const named = (name) => market.find((f) => f.activity_type === name);
  const exact = named(loc.activity_type) ?? named(`${loc.activity_type}_residual_mix`) ?? named(`${loc.activity_type}_no_instrument_fallback`);
  if (exact) return exact;
  // older grid factors have no namesake: use the country's fallback only when there is exactly one
  const country = loc.country_code ? market.filter((f) => f.country_code === loc.country_code && f.activity_type.endsWith('_no_instrument_fallback')) : [];
  return country.length === 1 ? country[0] : null;
}

// default first, then certificates and the client's own supplier factors
export function marketChoices(factors, loc) {
  const first = defaultMarket(factors, loc);
  const others = factors.filter((f) => isMarketFactor(f) && f.unit === loc.unit && f !== first
    && !f.retired && (f.org_id ? f.category === loc.category : /certificate|ppa/.test(f.activity_type)));
  return first ? [first, ...others] : others;
}
