---
name: remotion-license
description: Answer Remotion licensing questions, open checkout for a configured license, and manage project members and invitations.
version: 4.0.548
---

# Remotion License

For questions about Remotion licensing, read the relevant resource.

- [License](https://www.remotion.dev/docs/license.md)
- [License FAQ](https://www.remotion.dev/docs/license/faq.md)
- [Terms and Conditions](https://www.remotion.dev/docs/terms.md)

See [License & Pricing](https://www.remotion.dev/docs/license/pricing) to buy a license.

## Use the Remotion MCP server

For checkout or team management, call `list_projects` to find the requested project, the user's role, and the available billing periods. Let the user complete the client's OAuth sign-in prompt. Use the returned project ID for subsequent calls. If the MCP tools are unavailable, direct the user to the [Remotion Dashboard](https://www.remotion.dev/dashboard).

### Buy a license

Use the requested billing period, Creator seats, Automators selection, and render packs. One pack covers 1,000 renders per month. For Player-only use, enable Automators and select zero packs. Set `enterprise` when the user requests an Enterprise license. If the project has no saved usage description, ask how the user intends to use Remotion and pass it as `usagePurpose`.

Show the [license terms](https://www.remotion.dev/docs/terms-4-0) before calling `buy_license`. Set `acceptedTerms` to `true` only after the user agrees. The client may offer to open Stripe Checkout directly. Otherwise, present the returned `checkoutUrl` so the user can review the price and complete payment in their browser.

### Manage a team

Use `list_team_members` to find active members and pending invitations for the project.

- To invite someone, call `invite_team_member` with their email and requested role. Members can invite a `MEMBER`. Owners can invite a `MEMBER` or an `OWNER`.
- To change a member's role, call `update_team_member_role` with their `userId` and the new role. This requires a project owner.
- To remove a member or leave the project, call `remove_team_member` with the member's `userId`. Removing someone else requires a project owner. The project must retain at least one owner.
- To revoke a pending invitation, call `revoke_team_invitation` with the invited email address. This requires a project owner.
