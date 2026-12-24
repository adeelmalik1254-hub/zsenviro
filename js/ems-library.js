// ZSEnviro: ready options for the ISO 14001 forms. Choosing one fills the boxes; the user checks and saves.
// They never set dates, scores, owners, status or approval: those must come from what really happened.
const rows = (keys, list) => list.map(([name, ...v]) => [name, Object.fromEntries(keys.map((k, i) => [k, v[i]]))]);

export const READY = {
  scope: rows(['scope', 'exclusions'], [
    ['Manufacturing site', 'All activities at the site, including production, use of electricity and fuel, on-site transport, storage, maintenance and waste handling.', ''],
    ['Office', 'All activities at the office, including use of electricity, business travel, purchasing and waste handling.', ''],
    ['Warehouse and logistics', 'All activities at the warehouse, including storage, loading, vehicle use, electricity use and waste handling.', ''],
  ]),
  policy: rows(['body'], [
    ['Standard policy', 'We are committed to protecting the environment, including preventing pollution. We will meet our legal and other compliance obligations, set environmental objectives, and continually improve our environmental management system to improve our environmental performance. This policy applies to everyone working on our behalf and is available to interested parties.'],
    ['Manufacturing policy', 'We are committed to protecting the environment and preventing pollution from our production activities. We will use energy, water and materials carefully, reduce waste, control emissions and discharges, meet our compliance obligations, and continually improve our environmental management system and performance.'],
  ]),
  ems_context: rows(['kind', 'subject', 'detail', 'is_obligation'], [
    ['Internal: ageing equipment', 'internal', 'Ageing equipment', 'Older equipment can use more energy and leak more often.', 'false'],
    ['Internal: staff awareness', 'internal', 'Staff environmental awareness', 'Gaps in awareness can lead to poor waste segregation and spills.', 'false'],
    ['Internal: data records', 'internal', 'Completeness of environmental data', 'Missing bills and meter records reduce the accuracy of reporting.', 'false'],
    ['External: energy prices', 'external', 'Energy and fuel prices', 'Price changes affect operating cost and investment in efficiency.', 'false'],
    ['External: extreme weather', 'external', 'Extreme weather and climate change', 'Flooding, storms or heat can damage storage and disrupt operations.', 'false'],
    ['External: changing rules', 'external', 'Changes in environmental law', 'New limits or reporting duties can affect operations.', 'false'],
    ['Party: regulator', 'party', 'Environmental regulators', 'Expect permits, limits and reporting deadlines to be met.', 'true'],
    ['Party: customers', 'party', 'Customers and buyers', 'Expect environmental and emissions information.', 'false'],
    ['Party: neighbours', 'party', 'Local community and neighbours', 'Expect no nuisance from noise, odour, dust or discharges.', 'false'],
    ['Party: employees', 'party', 'Employees and contractors', 'Expect a safe site and clear environmental instructions.', 'false'],
  ]),
  aspects: rows(['activity', 'aspect', 'impact', 'condition'], [
    ['Electricity use', 'Electricity use', 'Grid electricity consumption', 'Greenhouse gas emissions', 'normal'],
    ['Vehicle fuel use', 'On-site transport', 'Diesel and petrol combustion', 'Air pollution and climate change', 'normal'],
    ['Boiler or heater', 'Boilers and heating', 'Fuel combustion', 'Air pollution and climate change', 'normal'],
    ['Generator', 'Standby generator', 'Exhaust emissions and noise', 'Air pollution and noise nuisance', 'abnormal'],
    ['Equipment start-up and maintenance', 'Maintenance and start-up', 'Used oil and contaminated waste', 'Soil and water contamination', 'abnormal'],
    ['Water use', 'Production and cleaning', 'Water consumption', 'Depletion of water resources', 'normal'],
    ['Wastewater', 'Production and cleaning', 'Wastewater discharge', 'Water pollution', 'normal'],
    ['General waste', 'Waste handling', 'Waste generation and disposal', 'Landfill use and pollution', 'normal'],
    ['Hazardous waste', 'Chemical and oil handling', 'Hazardous waste generation', 'Soil and water contamination', 'normal'],
    ['Refrigerants', 'Cooling and air conditioning', 'Refrigerant leak', 'Climate change', 'abnormal'],
    ['Noise', 'Plant operation', 'Noise', 'Disturbance to neighbours', 'normal'],
    ['Fuel spill', 'Fuel storage and refuelling', 'Diesel or petrol spill', 'Soil and water contamination', 'emergency'],
    ['Chemical spill', 'Chemical storage', 'Chemical spill', 'Soil and water contamination', 'emergency'],
    ['Fire', 'Site operations', 'Smoke and contaminated firewater', 'Air and water pollution', 'emergency'],
  ]),
  ems_risks: rows(['kind', 'description', 'action'], [
    ['Risk: missed legal deadline', 'risk', 'A legal reporting deadline is missed', 'Keep a deadline list with a named owner and check it monthly'],
    ['Risk: spill', 'risk', 'A fuel or chemical spill contaminates soil or drains', 'Provide containment and spill kits, and run spill drills'],
    ['Risk: flooding', 'risk', 'Flooding damages stored fuel, chemicals or waste', 'Raise or bund storage and check drainage'],
    ['Opportunity: energy saving', 'opportunity', 'Lower energy use and cost through efficiency', 'Survey energy use and plan improvements'],
    ['Opportunity: recycling', 'opportunity', 'Less waste sent to landfill', 'Segregate waste and arrange recycling'],
    ['Opportunity: electric vehicles', 'opportunity', 'Lower fuel use by electrifying vehicles', 'Assess which vehicles can be replaced and plan charging'],
  ]),
  objectives: rows(['objective', 'target', 'indicator'], [
    ['Cut electricity use', 'Reduce electricity use', 'Lower kWh than the baseline year', 'Monthly electricity bills or meter readings'],
    ['Cut vehicle fuel emissions', 'Reduce transport fuel emissions', 'Lower tCO2e than the baseline year', 'Fuel purchase records'],
    ['Cut water use', 'Reduce water use', 'Lower water use than the baseline year', 'Water bills or meter readings'],
    ['Cut landfill waste', 'Reduce waste sent to landfill', 'Lower tonnage to landfill than the baseline year', 'Waste transfer records'],
    ['Prevent spills', 'Prevent spills reaching soil or drains', 'No reportable spills in the year', 'Incident log'],
  ]),
  ems_training: rows(['job_role', 'competence', 'training', 'checked_how'], [
    ['Spill response', 'Site operator', 'Respond to fuel and chemical spills', 'Spill response training', 'Observed during a drill'],
    ['Waste segregation', 'All staff', 'Segregate and store waste correctly', 'Waste handling briefing', 'Workplace inspection'],
    ['Environmental awareness', 'All staff', 'Know the policy, significant aspects and own duties', 'Environmental awareness induction', 'Short questions after the briefing'],
    ['Internal auditor', 'Internal auditor', 'Audit an environmental management system', 'ISO 14001 internal auditor course', 'Certificate and a reviewed audit'],
    ['Efficient driving', 'Driver', 'Fuel-efficient driving and fuel record keeping', 'Fuel-efficient driving briefing', 'Review of fuel records'],
    ['Legal duties', 'Environment manager', 'Identify and track compliance obligations', 'Environmental law briefing', 'Review of the obligations list'],
  ]),
  ems_emergencies: rows(['scenario', 'response'], [
    ['Fuel spill', 'Fuel spill during storage or refuelling', 'Stop the transfer. Remove ignition sources. Block drains. Contain with a spill kit. Report to the site lead. Dispose of used absorbents as hazardous waste.'],
    ['Chemical spill', 'Chemical spill', 'Keep people away. Check the safety data sheet. Wear protective equipment. Contain the spill and block drains. Report it and dispose of the waste correctly.'],
    ['Fire', 'Fire on site', 'Raise the alarm and evacuate. Call the fire service. Tackle only small fires if trained. Stop firewater entering drains where safe.'],
    ['Flood', 'Flooding of storage areas', 'Move fuel, chemicals and waste to higher ground where safe. Isolate power. Check for contamination afterwards.'],
    ['Refrigerant leak', 'Refrigerant leak', 'Ventilate the area. Keep people away. Call a qualified technician. Record the quantity recharged.'],
  ]),
  ems_audits: rows(['title', 'scope'], [
    ['Full system audit', 'Internal audit of the whole system', 'All requirements of ISO 14001 and all site activities'],
    ['Compliance audit', 'Compliance audit', 'Legal and other obligations, deadlines and evidence'],
    ['Operations audit', 'Operational control audit', 'Fuel, chemical and waste handling and emergency readiness'],
  ]),
  actions: rows(['source', 'problem'], [
    ['Waste mixed', 'inspection', 'Hazardous and general waste found mixed in the same container'],
    ['Spill kit', 'inspection', 'Spill kit missing or incomplete at a storage area'],
    ['Missed record', 'audit', 'Required environmental record was not available'],
    ['Complaint', 'complaint', 'Complaint received about noise, odour or dust'],
    ['Spill', 'incident', 'Fuel or chemical spill occurred'],
  ]),
  ems_reviews: rows(['changes', 'resources', 'conclusions', 'decisions'], [
    ['System working', 'Changes in context, interested parties, obligations, significant aspects and risks were reviewed.', 'Resources and communications were reviewed.', 'The system is suitable, adequate and effective.', 'Continue the current objectives and audit programme.'],
    ['Improvement needed', 'Changes in context, interested parties, obligations, significant aspects and risks were reviewed.', 'Additional resources are needed.', 'The system is suitable but not yet fully effective.', 'Assign owners and dates to close the open gaps.'],
  ]),
};
