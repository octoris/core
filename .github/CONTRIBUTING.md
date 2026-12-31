# Contributing

I am open to, and grateful for, any contributions made to this project.

Please abide by the linter setup which uses [neostandard](https://github.com/neostandard/neostandard) rules, you can check them with `npm run lint`

Please make sure all PRs are pointed at the `main` branch

## Commit Messages

Please write and use meaningful and helpful commit messages for your contributions and changes. I am currently not using it, but please feel free to use [commitizen](https://www.npmjs.com/package/commitizen) if you're more comfortable or prefer to use it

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
3. When CI is done, publish with `npm publish`
4. Tag the commit, like `v0.5.0`, and push the tag
