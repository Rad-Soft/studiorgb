# Code signing with SignPath Foundation

Release installers are signed for free through [SignPath Foundation](https://signpath.org) (open-source program).
Signing removes the "Windows protected your PC" SmartScreen warning once the certificate has built reputation.

How it works: pushing a version tag runs [`.github/workflows/release.yml`](../.github/workflows/release.yml), which
builds the installer on a GitHub-hosted runner, uploads it as a workflow artifact, submits it to SignPath, waits
for a maintainer to **approve the signing request** in SignPath, then publishes the signed installer as a GitHub release.

## One-time setup (maintainers)

1. **Turn on multi-factor authentication** for every Rad-Soft member on GitHub (SignPath Foundation requires MFA for the repository and for SignPath).
2. **Apply** at [signpath.org](https://signpath.org) for the open-source program with the repository URL
   `https://github.com/Rad-Soft/studiorgb`. Requirements this repo already meets: OSI license (MIT), public source,
   builds on GitHub Actions, a released version, and a "Code signing policy" section in the README.
3. Once approved, in the **SignPath web app**:
   - **Trusted build systems** → add **GitHub.com** and link it to the project.
   - Create (or use the provided) **project** with slug `studiorgb`.
   - **Artifact configuration** → new configuration with slug `installer`; paste [`.signpath/artifact-configuration.xml`](../.signpath/artifact-configuration.xml).
   - **Signing policy** with slug `release-signing` that uses the SignPath Foundation certificate, has GitHub.com as trusted build system, and requires **manual approval** by an approver.
   - Create a **CI user** (or API token) with *submitter* permission on that signing policy and copy its API token.
4. In **GitHub → Rad-Soft/studiorgb → Settings → Secrets and variables → Actions**:
   - Secret `SIGNPATH_API_TOKEN` = the API token from step 3.
   - Variable `SIGNPATH_ORGANIZATION_ID` = your SignPath organization id (shown in the SignPath web app).
   - Optional variables `SIGNPATH_PROJECT_SLUG` / `SIGNPATH_POLICY_SLUG` if you chose slugs other than `studiorgb` / `release-signing`.

## Releasing

```sh
npm version 1.0.1          # bumps package.json and creates tag v1.0.1
git push --follow-tags
```

Then open the signing request in SignPath (the workflow log prints its URL) and approve it. The workflow waits up to
4 hours, verifies the signature, and publishes the release with `StudioRGB-Setup-<version>.exe`.

The tag must match `package.json`'s version; the workflow refuses to build otherwise. SignPath also checks the
installer's embedded product name (`StudioRGB`) and version, so a renamed or tampered file won't be signed.
