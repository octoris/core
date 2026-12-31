# Contributing

I am open to, and grateful for, any contributions made to this project.

Please abide by the linter setup which uses [neostandard](https://github.com/neostandard/neostandard) rules, you can check them with `npm run lint`

Please make sure all PRs are pointed at the `development` branch

## Commit Messages

Please write and use meaningful and helpful commit messages for your contributions and changes. Start them with a simple label that says what kind of change it is, like `Added:`, `Updated:`, `Fixed:`, `Removed:` or `Chore:`

## Testing

Tests use the [Node.js built-in test runner](https://nodejs.org/api/test.html). Please follow the testing setup for any new, or changing functionality. Obviously all tests should be passing when you go to open your PR.

## Documentation

The [documentation site](https://octoris.dusty.codes) is made from the comments in `lib` and the files in `guides`. When you change how something works, please update those too. You can look at the result with `npm run docs:serve`

## Developing

- All functionality should be pure functions
- The frameworks goal is to be 100% functional
- Please comment and describe your code that may seem confusing at first glance
- Please do not add classes or extensive prototypes (This is a functional framework remember)
  - This does not apply to external libraries that are approved to use however
- Please assign issues/tickets to yourself you plan on taking on

## Releasing

1. Add the changes to `CHANGELOG.md`
2. Set the version with `npm version <version> --no-git-tag-version`, commit it and push
3. Merge `development` into `main` with a PR, this also updates the documentation site
4. When CI is done, publish with `npm publish`
5. Tag the commit on `main`, like `v0.5.0`, and push the tag
