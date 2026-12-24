# Vendored development dependencies

The Zana plugin SDK root runtime (`dist/index.js`) is built from salesforce/zana at c35d8351f18a04e7b690907135bdc8ca84e03031 (2.8.1) with Node 22 and `npm pack` in `packages/plugin-sdk`. This version validates sandbox grants. The remaining SDK files, including the standalone declarations, and the UI snapshot come from salesforce/zana at 643e1a124d0ee213e8733e1da543684f5a676c50 plus the working SDK/UI changes present during extraction on 2026-10-29. Both are MIT-licensed; see LICENSE. The SDK is not currently published on public npm. They are local, versioned build inputs; the released runtime has no workspace dependency. The existing sf-agentic-tools tarball, checksum and notices remain in this directory.

Local UI compatibility patch (2026-11-05): `popover-picklist.tsx` accepts bounded `triggerProps` for validation, help-text, blur and data attributes. This preserves field accessibility when replacing native selects. Disabled triggers (including inherited fieldsets) cannot select portaled options. Menu navigation stops propagation so searchable lists move one row per key and Escape closes only the picker. Tab closes the menu and resumes the owning form’s focus order. Covered by `src/app/components/SalesforcePicklist.dom.test.tsx`; no upstream dependency refresh.

Local UI compatibility patch (2026-11-29): the click and keyboard menu opens inside its nearest modal dialog so the form can still receive focus. The portal target and scroll-preserving Tab behavior are backported from the Zana host’s `packages/ui/src/popover-picklist.tsx`, Git blob `2a34741ef49be1f0fa49343f17e90d93810d93c0`, and covered by the same picker tests.

AGENTSCRIPT_LICENSE.txt preserves the Apache 2.0 license supplied by the pinned @sf-agentscript/agentforce 2.16.5 dependency. The compiled distribution includes it alongside the plugin NOTICE and the bundled toolkit/visualizer notices.

The Calendar Agenda export in `zcc-ui` follows Zana’s shared implementation. Refresh it from a Zana checkout with `node scripts/sync-calendar-ui.mjs <plugin>/vendor/zcc-ui`.

The Cockpit Canvas export follows the same shared UI source. Refresh both with `node scripts/sync-cockpit-ui.mjs <plugin>/vendor/zcc-ui`.

The Sales and Support integration includes the local Cockpit Canvas loading stencil and compact layout changes.
