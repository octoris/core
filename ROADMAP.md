# Roadmap

This is what we want to do before Octoris 1.0. The order can change, there are no dates, and more stuff may even get added!

## The road to 1.0

Every step that changes something for you comes out as a small 0.x release, so it gets used before the next one.

1. **Test on more systems**, Node.js 26 and Windows next to Node.js 24 on Linux
2. **A security policy**, with a private way to report problems and automatic scans
3. **Early answers that always arrive**. A client that asks to close the connection can still miss a 413 when its body is large
4. **A second real app**, with logins, sessions, forms and uploads. It shows us what is missing or annoying
5. **One last look at every name and option**. Anything that has to break, breaks here, all in one release
6. **A security check** by people who didn't write Octoris
7. **A guide for going live**, about HTTPS, proxies and timeouts
8. **A release candidate**, and then 1.0

## New features

Before 1.0, a new feature has to really shine: it makes Octoris a lot nicer to use, much faster, or safer. These are ideas and not promises, the second app will show which ones we need:

- Signed cookies, so users can't change what is in them
- Security headers in one line
- Live updates that end by themselves when the server stops

Smaller improvements can come in any minor version after that. Octoris stays without dependencies, whatever we add.

Do you have an idea, or are you missing something? [Open an issue](https://github.com/octoris/core/issues) and tell us what you are building.

## Versions

Octoris follows [semantic versioning](https://semver.org):

- **Major** when something breaks
- **Minor** when something is added
- **Patch** when something is fixed

Before 1.0, a change that breaks something is a new minor version, like 0.7.0. The [changelog](CHANGELOG.md) always says what to do about it.

These count as breaking: names, options, types, error codes, stricter default limits, and dropping a version of Node.js. The text of an error message can change at any time, so check the `code` instead.
