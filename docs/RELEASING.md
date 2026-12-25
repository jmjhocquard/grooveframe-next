# Releasing

## Once for the repository

- npm: a release can go out without npm. While `npm` is `false` in `apps/site/site.ts`, the guide and the examples install the packages from the files
  of the release and never ask the registry for them; `node tools/examples.ts --check`, part of `pnpm check`, watches over that. It is `true` since the
  organisation `grooveframe` exists and belongs to the maintainer: if someone else owned the name, their code would be installed.
- Commits: set `user.email` of the clone to the no-reply address that GitHub shows under Settings, Emails, before the first commit and the first tag.
- Make the repository private first, let the checks run in all three browsers there, and make it public once they pass. Some browsers on GitHub's machines
  bring video encoders that a local one lacks, so the film tests may do more there.
- Settings, Pages: source "GitHub Actions".
- Settings, Environments, `github-pages`: allow tags that match `v*`. By default only the main branch may deploy, and the release would stop at its
  last step.
- Settings, Code security: private vulnerability reporting on. `SECURITY.md` refers to it.

## A release

1. No workflow publishes to npm: step 5 does, by hand. Check beforehand that `npm whoami` answers, because a login lasts only a short while.
2. Set the version in the six `packages/*/package.json` and in `apps/site/site.ts`, run `node tools/examples.ts`, which writes the version and the source
   of the packages into the examples, and describe the changes in `CHANGELOG.md`.
3. Run `pnpm check`, `pnpm test:browser` and `pnpm test:consumer`. After a change to a material, look at the pictures too.
4. Merge, wait for the checks on `main`, then tag that commit: `git tag -a v1.2.3 -m v1.2.3 && git push origin v1.2.3`.

   The tag starts `release.yml`. It checks and builds everything once more, creates the GitHub release with the packed packages and the stand-alone
   files, and then puts the site online. A tag that does not match the versions stops it before anything is public.

5. npm, from the tagged commit: `pnpm build && pnpm -r --filter "./packages/*" publish --access public --no-git-checks`. The last word is needed
   because a tag is no branch: check with `git status` that nothing is changed. A package that still says
   `"private": true` is left out.
6. Look at the result from outside: open the start page, the studio and a page of the guide, put the script tag of the guide into an empty page, and
   install the packages in an empty project.

## Going back

- **Site and stand-alone files:** run the workflow "Site" with the tag of the last good release. It takes a few minutes; browsers may keep
  the old files for ten more.
- **npm:** a published version cannot be replaced. Point newcomers at the last good one, `npm dist-tag add @grooveframe/viewer@1.2.2 latest`, and
  mark the bad one, `npm deprecate @grooveframe/viewer@1.2.3 "Use 1.2.4"`; both for each of the six packages.
- **Code:** revert on `main` and release the next version. Tags and releases are never moved or rewritten.

## Files of earlier releases

A deployment replaces the whole site. Both workflows therefore fetch the stand-alone archives of all releases and run `node tools/earlier.ts <folder>`: each release keeps
its folder, such as `v1.0.0/`, and engine files that only an earlier release has stay beside the newest ones in `v1/`. Do not delete the
`grooveframe-standalone-*.zip` of a release, or its addresses stop working with the next deployment.
