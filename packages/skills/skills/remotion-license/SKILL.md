---
name: remotion-license
description: Answer Remotion licensing questions, create a project for checkout, open checkout for a configured license, and manage project members and invitations.
version: 4.0.550
---

# Remotion License

Remotion's [License](https://www.remotion.dev/docs/license.md) says: Remotion is free to use for individuals and organizations with a headcount of up to 3 people.

## Questions about our license

To help the user about questions about Remotion's license, refer to:

- [License FAQ](https://www.remotion.dev/docs/license/faq.md)
- [Terms and Conditions](https://www.remotion.dev/docs/terms.md)
- [5.0 changes](https://www.remotion.dev/docs/license/5-0-changes.md)

See [License & Pricing](https://www.remotion.dev/docs/license/pricing) to buy a license.

## Buy a license

You can help the user buy a license if you have assessed that you deemed they need one and they agree to proceed with the purchase.

### Remotion MCP server

We expose a streaming HTTP Remotion MCP server: https://remotion.dev/mcp.  
If the Remotion MCP server is available, you can help the user buy a license through it. For this, https://www.remotion.dev/docs/license/mcp.md.

MCP checkout is available for projects with the standard billing setup of a new project. Use `monthly` for the billing period. For projects with grandfathered or custom pricing, automatic billing, or a linked Stripe customer or subscription (including a canceled subscription), share the project Plan page link returned by `buy_license`.

Use the requested Creator seats, Automators selection, and render packs. One pack covers 1,000 renders per month. For Player-only use, enable Automators and select zero packs. Set `enterprise` when the user requests an Enterprise license at standard pricing. If the project has no saved usage description, ask how the user intends to use Remotion and pass it as `usagePurpose`.

Show the [license terms](https://www.remotion.dev/docs/terms-4-0) before calling `buy_license`. Set `acceptedTerms` to `true` only after the user agrees. The client may offer to open Stripe Checkout directly. Otherwise, present the returned `checkoutUrl` so the user can review the price and complete payment in their browser.

### Through a browser

Navigate to the [Remotion Dashboard](https://www.remotion.dev/dashboard) in a WebMCP-capable browser. Use the tools exposed by that tab.

1. If redirected to sign in, call `request_email_sign_in` with the user's `email`. This also works for new accounts. Ask the user to open the emailed link in the same browser. For Google or GitHub, let the user sign in with the corresponding button. Continue on the signed-in dashboard.
2. Call `list_projects` and select the user's intended project. If they need a new project, call `create_project` with their legal entity's `name`. Use the returned `projectSlug` for the following calls.
3. Call `preview_license_plan` with `projectSlug` and the requested plan options. Use `creatorSeats` for the number of people using Remotion for Creators, `automators` for apps and automation, and `renderPacks` for prepaid packs of 1,000 monthly renders. For Player-only use, pass `automators: true` and `renderPacks: 0`. Set `enterprise` or `period` when requested.
4. When the preview returns `operation: "checkout"`, show the user the proposed configuration, `proposedUsd`, billing `period`, and `termsUrl`. If it returns `"update"`, the project already has a subscription. Report that to the user before making any change.
5. To proceed with the purchase, call `start_license_checkout` in the same tab with `projectSlug` and the returned `previewId`. Include the user's `usagePurpose` if the project has no saved description. If the preview is stale, repeat the preview and review the new quote. The user accepts the terms in the browser and completes payment in Stripe Checkout.
6. After Stripe returns to the dashboard, call `get_license` with `projectSlug` to verify the license is active before reporting a successful purchase.

### After buying a license

#### Add team members using Remotion MCP

If Remotion MCP is installed:

- Use `list_team_members` to find active members and pending invitations for the project.
- To invite someone, call `invite_team_member` with their email and requested role. Members can invite a `MEMBER`. Owners can invite a `MEMBER` or an `OWNER`.
- To change a member's role, call `update_team_member_role` with their `userId` and the new role. This requires a project owner.
- To remove a member or leave the project, call `remove_team_member` with the member's `userId`. Removing someone else requires a project owner. The project must retain at least one owner.
- To revoke a pending invitation, call `revoke_team_invitation` with the invited email address. This requires a project owner.

### Add license keys to the project

After a purchase, ask whether the user wants to save the public license key in the project's `remotion.config.ts`. Only after they agree, replace the placeholder below with the returned `publicLicenseKey` and add the call to the config.

```tsx
Config.setPublicLicenseKey('rm_pub_...');
```

#### Remotion MCP server

Call `list_projects` to find the intended project, then call `get_license_keys` with its `id` as `projectId`.

#### Through a browser

Open the [Remotion Dashboard](https://www.remotion.dev/dashboard) in a WebMCP-capable browser and sign in as described above. Call the tab's `list_projects` to find the intended project, then call `get_license_keys` with its `projectSlug`.

Both tools return `publicLicenseKey` and `licenseKeysPageUrl`. If the public key is `null`, leave the config as it is and direct the user to the returned page. For server-side rendering, the user can copy their private key from that page into their server environment.
