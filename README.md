# Alder Street

A landing page for a fictional in-person therapy practice in Minneapolis, built as a portfolio piece. Implemented in Next.js (App Router, TypeScript, CSS Modules) from the design in `../project/Alder Street.dc.html`.

## Getting started

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Structure

- `src/app/` — root layout, global tokens/resets (`globals.css`), the single page (`page.tsx`)
- `src/components/` — one component + CSS Module per section (`Hero`, `Team`, `Groups`, `Booking`, `Faq`, ...)
- `src/lib/images.ts` — the site's photo sources, all hotlinked to `img.magnific.com`

## Images

Photos are hotlinked rather than committed to the repo — see the comment at the top of `src/lib/images.ts` for why (the environment this was built in has no outbound network access to image CDNs, so the licensed files could not be downloaded) and how to self-host them instead.

## Interactivity

The quick-call button and the booking form (`QuickCallForm.tsx`, `Booking.tsx`) are client components with local state that mirror the prototype's mocked behavior — they don't submit anywhere yet. Wire them up to a real intake endpoint before this goes live.
