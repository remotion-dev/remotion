---
name: remotion-license
description: Answer Remotion licensing questions, create a project for checkout, open checkout for a configured license, and manage project members and invitations.
version: 4.0.549
---

# Remotion License

For questions about Remotion licensing, read the relevant resource.

- [License](https://www.remotion.dev/docs/license.md)
- [License FAQ](https://www.remotion.dev/docs/license/faq.md)
- [Terms and Conditions](https://www.remotion.dev/docs/terms.md)

See [License & Pricing](https://www.remotion.dev/docs/license/pricing) to buy a license.

## Use the Remotion MCP server

For project creation, checkout, or team management, first call `list_projects` to find the requested project, the user's role, and the available billing periods. Let the user complete the client's OAuth sign-in prompt. For an existing project, use its `id` as `projectId` in subsequent calls. If the MCP tools are unavailable, direct the user to the [Remotion Dashboard](https://www.remotion.dev/dashboard).

### Create a project

If the user requests a new project, or there is no suitable project and the user agrees to create one, call `create_project`. Set `name` to the legal entity name supplied by the user (1–200 characters after trimming). For checkout, ask how the user intends to use Remotion if they haven't already said. Pass their description as `usagePurpose` (optional, 1–4,000 characters after trimming). The tool returns `projectId`, `name`, and `slug`. Pass the returned `projectId` to `buy_license`.

### Buy a license

MCP checkout is available for projects with the standard billing setup of a new project. Use `monthly` for the billing period. For projects with grandfathered or custom pricing, automatic billing, or a linked Stripe customer or subscription (including a canceled subscription), share the project Plan page link returned by `buy_license`.

Use the requested Creator seats, Automators selection, and render packs. One pack covers 1,000 renders per month. For Player-only use, enable Automators and select zero packs. Set `enterprise` when the user requests an Enterprise license at standard pricing. If the project has no saved usage description, ask how the user intends to use Remotion and pass it as `usagePurpose`.

Show the [license terms](https://www.remotion.dev/docs/terms-4-0) before calling `buy_license`. Set `acceptedTerms` to `true` only after the user agrees. The client may offer to open Stripe Checkout directly. Otherwise, present the returned `checkoutUrl` so the user can review the price and complete payment in their browser.

### Manage a team

Use `list_team_members` to find active members and pending invitations for the project.

- To invite someone, call `invite_team_member` with their email and requested role. Members can invite a `MEMBER`. Owners can invite a `MEMBER` or an `OWNER`.
- To change a member's role, call `update_team_member_role` with their `userId` and the new role. This requires a project owner.
- To remove a member or leave the project, call `remove_team_member` with the member's `userId`. Removing someone else requires a project owner. The project must retain at least one owner.
- To revoke a pending invitation, call `revoke_team_invitation` with the invited email address. This requires a project owner.
