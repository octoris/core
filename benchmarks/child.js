// Runs one server in its own process, so that servers do not slow each other down
const { start } = await import(`./servers/${process.argv[2]}.js`)

process.on('message', () => {
  const { user, system } = process.cpuUsage()

  process.send({ cpu: user + system })
})

process.send({ port: await start() })
