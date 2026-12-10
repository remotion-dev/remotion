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

See [License & Pricing](https://www.remotion.dev/docs/license/pricing) to compare plans.

## Buy a license in the browser with WebMCP

Navigate to the [Remotion Dashboard](https://www.remotion.dev/dashboard) in a WebMCP-capable browser. Use the tools exposed by that tab.

1. If redirected to sign in, call `request_email_sign_in` with the user's `email`. This also works for new accounts. Ask the user to open the emailed link in the same browser. For Google or GitHub, let the user sign in with the corresponding button. Continue on the signed-in dashboard.
2. Call `list_projects` and select the user's intended project. If they need a new project, call `create_project` with their legal entity's `name`. Use the returned `projectSlug` for the following calls.
3. Call `preview_license_plan` with `projectSlug` and the requested plan options. Use `creatorSeats` for the number of people using Remotion for Creators, `automators` for apps and automation, and `renderPacks` for prepaid packs of 1,000 monthly renders. For Player-only use, pass `automators: true` and `renderPacks: 0`. Set `enterprise` or `period` when requested.
4. When the preview returns `operation: "checkout"`, show the user the proposed configuration, `proposedUsd`, billing `period`, and `termsUrl`. If it returns `"update"`, the project already has a subscription. Report that to the user before making any change.
5. To proceed with the purchase, call `start_license_checkout` in the same tab with `projectSlug` and the returned `previewId`. Include the user's `usagePurpose` if the project has no saved description. If the preview is stale, repeat the preview and review the new quote. The user accepts the terms in the browser and completes payment in Stripe Checkout.
6. After Stripe returns to the dashboard, call `get_license` with `projectSlug` to verify the license is active before reporting a successful purchase.

## Use the Remotion MCP server

If using the Remotion MCP server, let the user complete the client's OAuth sign-in prompt. First call the server's `list_projects` to find the requested project and the user's role. For an existing project, use its `id` as `projectId` in subsequent server calls. If the server tools are unavailable, use the dashboard flow above.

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
