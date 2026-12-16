# Security Policy

## Our Commitment

Margen is developed with security and privacy as fundamental architectural principles. We aim to protect the confidentiality, integrity, and availability of user data throughout the application lifecycle.

Our approach follows the principles of Security by Design, Privacy by Design, least privilege, and responsible vulnerability management.

## Supported Versions

Security updates are provided for the latest stable release.

| Version | Supported |
| --- | --- |
| Latest stable release | :white_check_mark: |
| Development branch (`main`) | :white_check_mark: |
| Previous stable releases | :x: |
| Experimental and archived builds | :x: |

Users are encouraged to keep Margen updated to the latest stable version.

## Reporting a Vulnerability

If you discover a potential security vulnerability in Margen, please report it privately through GitHub's **Report a vulnerability** feature under the repository's Security tab, when available.

Please do not disclose security vulnerabilities through public GitHub issues, discussions, pull requests, or social media before coordinated disclosure.

### What to Include

A vulnerability report should contain, where applicable:

- A clear description of the vulnerability.
- Affected application versions and platforms.
- Steps to reproduce the issue.
- Expected and observed behavior.
- Potential security or privacy impact.
- Relevant logs, screenshots, or proof-of-concept code.
- Suggested mitigations, if available.

Please remove personal information, credentials, access tokens, and private documents from submitted evidence.

## Scope

Security reports may include, but are not limited to:

- Unauthorized access to locally stored information.
- Exposure of notes, attachments, or workspace metadata.
- SQLite injection and database integrity vulnerabilities.
- Arbitrary code execution.
- Unsafe file handling and path traversal.
- Malicious document or attachment processing.
- Import and export vulnerabilities.
- Markdown and content-rendering vulnerabilities.
- Dependency and software supply chain vulnerabilities.
- Unauthorized network communication.
- Sensitive information exposed through logs or diagnostics.
- Resource exhaustion and denial-of-service vulnerabilities.
- Data corruption or loss caused by security-related defects.
- Platform-specific security vulnerabilities affecting Android or iOS.

## Response Process: 

Whenever I have time. 

Reports are evaluated according to their technical validity, exploitability, affected components, and potential impact on users.

When a vulnerability is confirmed, we will work toward an appropriate remediation and, where necessary, publish a security advisory.

If a report is declined, we aim to provide an explanation when sufficient information is available.

## Vulnerability Severity

Margen uses the Common Vulnerability Scoring System (CVSS) as a reference for vulnerability assessment, alongside application-specific security and privacy considerations.

| Severity | CVSS Score |
| --- | --- |
| Critical | 9.0–10.0 |
| High | 7.0–8.9 |
| Medium | 4.0–6.9 |
| Low | 0.1–3.9 |
| None | 0.0 |

Remediation priorities may also consider active exploitation, data sensitivity, platform exposure, and the availability of effective mitigations.

## Responsible Disclosure

We encourage good-faith security research and coordinated vulnerability disclosure.

Researchers are expected to:

- Avoid accessing
