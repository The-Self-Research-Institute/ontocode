module.exports = async function requireUpdateHost(context) {
  const targets = (context && context.targets) || [];
  if (targets.length > 0 && targets.every((t) => t.name === 'dir')) return;
  const host = process.env.ONTOCODE_UPDATE_HOST || '';
  if (!/^[A-Za-z0-9.-]+(:\d+)?$/.test(host)) {
    throw new Error(
      `ONTOCODE_UPDATE_HOST must be a bare host name such as ontocodeapi.selfresearch.org (got "${host}"); ` +
        'without it the installer cannot find updates.',
    );
  }
};
