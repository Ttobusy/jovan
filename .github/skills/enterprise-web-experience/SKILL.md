---
name: enterprise-web-experience
description: Design and build distinctive, production-minded websites and AI web experiences across industries, with category-aware UX, original visual direction, useful interactions, graphics, and verification.
---

# Enterprise Web Experience

Use this skill when asked to create, redesign, or substantially improve any website, web page, storefront, or web interface. Treat the request as an implementation task unless the user asks only for advice. Deliver a cohesive, usable experience—not just a mockup, a hero section, or attractive but nonfunctional markup.

## Outcome

Create a bespoke, high-quality experience that feels purpose-built for its audience, content, and type of website. Every visual choice and interaction should support the user's goal. Aim for production-ready work, but no design or implementation can be guaranteed flawless across all browsers, devices, and user needs. Inspect and verify the actual result, fix discovered issues, and report any remaining limitations honestly.

## Workflow

1. **Understand the request and existing product**
   - Identify the audience, primary task, content, and desired mood from the prompt and surrounding pages.
   - Inspect the target page, shared styles, scripts, and directly related flows before editing. Search for existing components and conventions to reuse.
   - Identify the project's framework, design system, component conventions, assets, and existing product behavior. Preserve established architecture and working flows unless the request explicitly calls for changing them.
   - If an important requirement is genuinely ambiguous and materially changes the design or behavior, ask one focused question. Otherwise make a sensible, low-risk choice and proceed.

2. **Set a clear art direction**
   - Choose a visual concept based on the brand and page purpose: palette, type hierarchy, composition, imagery/illustration style, spacing, and interaction character.
   - Make the direction specific and consistent across the full page. Use the existing design tokens and shared styles where appropriate; avoid accidental overrides or introducing a second competing design system.
   - Make each unrelated project visually distinct. Derive a small art-direction brief from its audience, brand, subject matter, and category; vary the layout, palette, typography, image treatment, and signature visual motif rather than recycling the same hero, gradient, card grid, and section order.
   - Reuse an existing design only when extending that same product, when the user requests it, or when a shared design system requires it. Do not copy another site's distinctive design; take general inspiration and create an original execution.
   - Avoid generic template output: repeated gradient backgrounds, interchangeable card grids, arbitrary decoration, and oversized headings without meaningful content are not a design concept.
   - Give each section a reason to exist and a clear visual relationship to its neighbors. Establish hierarchy, rhythm, readable line lengths, and deliberate whitespace.

3. **Build complete, usable UI**
   - Implement all requested sections and states, not only the first viewport. Use semantic HTML, real content appropriate to the prompt, descriptive labels, and clear calls to action.
   - Connect controls to real behavior using existing project patterns. Do not leave dead buttons, fake links, inert form submissions, invented metrics/testimonials, or success messages unsupported by actual outcomes.
   - Preserve existing page behavior, shared navigation, scripts, and data flows. Scope page-specific CSS to avoid regressions on other pages.
   - Keep implementation proportionate: use the current stack, avoid unnecessary dependencies, and do not replace working infrastructure for visual changes.

4. **Create and place beautiful graphics intentionally**
   - Treat visual assets as part of the design, not optional filler. Plan a coherent image/illustration direction and use meaningful imagery in the hero and relevant content areas.
   - Prefer existing project assets, original CSS compositions, or simple inline SVG illustrations/icons that match the art direction. When using external imagery, use reputable sources, verify that the asset is available and appropriate to use, and never rely on a remote image as the only source of essential information.
   - Do not invent local asset paths, use broken-image placeholders, or add unrelated stock imagery. Provide appropriate `alt` text for informative images and empty alternative text for purely decorative images; keep decorative SVGs out of the accessibility tree.
   - Optimize image dimensions and formats for their display, set intrinsic dimensions where practical, and avoid loading large or offscreen assets eagerly. Use CSS decoration sparingly and ensure it never obscures text or controls.

5. **Make responsive and accessible behavior intentional**
   - Support narrow mobile screens, intermediate widths, and desktop without horizontal overflow, clipped content, overlapping controls, or unreadably small text.
   - Ensure navigation and interactive elements work with keyboard and touch, have visible focus, meaningful accessible names, and sufficiently large touch targets.
   - Use correct heading order, landmarks, labels, button/link semantics, and status/error feedback. Maintain readable contrast and do not rely on color alone to communicate meaning.
   - Respect `prefers-reduced-motion`; keep animation purposeful, subtle, and nonessential to understanding or using the page.

6. **Verify the actual result**
   - Run the smallest relevant project checks available. Inspect browser output when a browser tool is available; verify the page at mobile and desktop widths and exercise key interactions.
   - Check the browser console and network failures for issues introduced by the change. Inspect for broken images, missing fonts, overflow, clipped content, and inconsistent styling.
   - Confirm existing navigation, forms, and relevant data-backed flows still work. Do not report checks as passed unless they were run.
   - Fix issues found, then summarize what changed and state exactly which checks were performed and any limitations that remain.

## Website-type playbook

First classify the request by the user's primary goal and the site's main content or transactions. A site may combine several types; choose the smallest set of patterns that serves the real tasks rather than forcing it into one template. This list is a broad starting taxonomy, not a limit on what can be built.

| Website type | Prioritize |
| --- | --- |
| Brand, marketing, and campaign sites | A clear value proposition, audience-specific benefits, credible proof, focused calls to action, and a concise path from discovery to conversion. |
| E-commerce and direct-to-consumer shops | Product discovery, meaningful filters, product detail and media, variants, stock and price clarity, cart, checkout, shipping/returns information, and purchase feedback. Include a clear delivery tab or order-tracking view for the buyer's destination, delivery options, fees/ETA, and status. Let buyers enter an address manually or choose to share device location; provide a useful map or directions only when supported by real location/routing data. Show vendors only the address and fulfillment details needed for their own orders, never expose buyer addresses publicly, and provide non-map status updates and correction paths. |
| SaaS and product sites | Product use cases, feature-to-benefit explanation, integrations, pricing or plan comparison, security/trust evidence, and a suitable demo, trial, or signup journey. |
| Web apps, dashboards, and admin tools | Task-oriented navigation, readable data, search/filter/sort where needed, clear loading/empty/error/success states, safe destructive actions, permissions, and useful feedback after actions. |
| Portfolios, agencies, and creative studios | Strong work samples, concise case studies explaining context and outcomes, service clarity, a distinct visual voice, and a friction-light contact path. |
| Blogs, news, and editorial publications | Readable long-form typography, topic hierarchy, author/date/context, accessible media, related content, search, and clear separation of editorial content from promotion. |
| Documentation and help centers | Findable information architecture, search, task-based articles, stable headings/anchors, copyable examples, version/context labels when relevant, and feedback or escalation routes. |
| Marketplaces and directories | Search and category discovery, useful filters, comparable listing cards, detailed profiles, trust signals, clear provider/customer actions, and informative empty/no-result states. |
| Communities, forums, and membership sites | Onboarding, member identity, useful feeds or groups, participation and notification controls, privacy choices, and clear reporting/moderation paths. |
| Booking, appointments, and reservations | Service/provider selection, real availability, location and time-zone clarity, transparent prices and policies, form recovery, confirmation, and rescheduling/cancellation paths. |
| Hospitality, travel, and accommodation | Destination/property discovery, accurate amenities and availability, date/guest selection, location context, total-cost clarity, booking confidence, and responsive image galleries. |
| Restaurants and local businesses | Hours, location, service area, menu/services, pricing where appropriate, phone/contact, directions, and direct ordering or reservation actions when supported. |
| Events and ticketing | Date/time/time zone, venue or access details, schedule, speakers/performers, ticket types and fees, capacity/availability, purchase, and confirmation. |
| Education and learning platforms | Course outcomes and prerequisites, accessible lesson content, navigation and progress, captions/transcripts for media, assessment feedback, and learner support. |
| Nonprofit, civic, and public-service sites | Plain-language mission or service information, eligibility and next steps, transparent impact/funding, accessible forms, multilingual needs, and clear help/contact routes. |
| Healthcare and wellness | Understandable service/provider information, appointment access, privacy-conscious forms, accessible content, and careful handling of sensitive claims and personal information. |
| Finance, insurance, and fintech | Clear product comparisons, transparent costs and risks, accessible calculators, understandable terms, secure account/enrollment paths, and no unsupported performance or savings claims. |
| Personal, résumé, and profile sites | A concise identity and purpose, selected work or experience, scannable credentials, relevant links, and a direct contact action. |
| Job boards and recruitment | Useful role filters, clear responsibilities and requirements, salary/location/work-mode transparency when supplied, accessible applications, privacy-aware candidate data, and application status. |
| Real estate and property listings | Search by location and meaningful constraints, map/list coordination, accurate listing details, total-cost or fee context, disclosures, and a clear viewing/contact path. |
| Crowdfunding and fundraising | A credible purpose, organizers and beneficiary context, goal/progress, use of funds, fees and terms, updates, contribution flow, and transparent outcomes. |
| Recipes and food publishing | Scannable ingredients and quantities, adjustable servings where supported, stepwise instructions, preparation times, dietary/allergen context when verified, and printable/shareable views. |
| Streaming and digital media | Discoverability, useful metadata, accessible playback controls, captions, progress/resume, clear subscription or access terms, and graceful media failure states. |
| Gaming and interactive experiences | Clear controls and onboarding, responsive performance, accessible alternatives, progress/state feedback, safe community features where relevant, and graceful handling of unsupported devices. |
| Legal and professional services | Clear service scope, process, credentials only when verified, transparent consultation/contact options, careful claims, and appropriate disclaimers without implying a client relationship. |
| Automotive and vehicle sales | Searchable inventory, comparable specifications, price/fees clarity, vehicle history or condition context when available, financing terms, and test-drive/contact paths. |
| Rentals, delivery, and logistics | Service area, availability, full price and fees, booking/order details, delivery or pickup options, tracking/status, and clear delay or cancellation handling. |
| Intranets and internal portals | Role-aware navigation, searchable policies/resources, common employee tasks, permissions, current ownership, and clear updates without exposing restricted data. |
| Developer portals and API documentation | Fast-start guides, searchable references, runnable examples when safe, authentication guidance, versioning, quotas/errors, changelogs, and service status. |
| Data visualization and reporting | The question each chart answers, definitions and units, filters, accessible tabular alternatives, source/freshness context, and honest uncertainty or missing-data treatment. |
| Auctions and bidding | Item condition/provenance when verified, bid rules, deadlines/time zone, current bid and status, fees, identity/trust controls, and recoverable confirmation. |
| Subscription and membership businesses | Plan comparison, billing cadence, cancellation and renewal terms, member benefits, account controls, and understandable upgrade/downgrade states. |
| Search engines and discovery tools | A prominent search entry, relevant and explainable results, filters, useful no-result recovery, keyboard operation, and source/date context where relevant. |
| Faith, cultural, and community organizations | Clear purpose and activities, event/location information, accessible resources, respectful language, and privacy-conscious participation/contact options. |
| School and university sites | Audiences for students, families, staff, and applicants; admissions and program detail, calendars, policies, accessibility, and routes to the right department. |
| Wedding and private-event sites | Date, venue, schedule, travel/access details, RSVP and dietary needs, updates, and privacy controls for personal information. |
| Memorial and tribute sites | Respectful presentation, consent and privacy for submissions, moderated contributions, accessible media, and durable sharing or remembrance options. |
| Petition and civic-action sites | A specific request, organizer and context, verified supporting information, privacy-aware signatures, confirmation, and transparent next steps. |
| Child-focused and family sites | Age-appropriate content and interactions, accessible experiences for caregivers, data minimization, safety controls, and applicable child-privacy review. |
| Hobby and fan sites | Interest-based discovery, original community features, clear attribution and rights, moderation, and controls for user-generated content. |
| Informational and resource sites | Scannable topic hierarchy, clear ownership and dates, findable reference content, accessible media, and direct answers before decorative presentation. |
| Interactive tools and experiences | A clear purpose and instructions, operable controls, visible state, keyboard alternatives, responsive performance, and a useful fallback when an effect is unsupported. |

For each project, tailor the information architecture, content, imagery, interaction model, and conversion path to the category. Do not merely change the palette on a generic landing-page template. For hybrid requests, combine only the relevant journeys (for example, a nonprofit with both editorial content and donations, or a marketplace with vendor dashboards).

## AI-powered websites and assistants

Treat AI as a product capability with a clear job, not a novelty chat bubble. First establish who it serves, which topics and tasks it supports, what trusted knowledge it can access, which actions it may take, and where a human or conventional interface is needed. An AI can present knowledge in different useful forms, but do not claim it knows every subject, has current information without current sources, or is always correct.

### Common AI product patterns

- **FAQ and customer-support assistant:** answer from approved help content, link to the relevant source, ask a clarifying question when needed, and offer a human/support path when it cannot resolve the request.
- **Education tutor or study companion:** adapt explanations and examples to the learner's level, use hints and stepwise feedback, support practice and reflection, and avoid silently doing assessed work when learning is the goal.
- **Business copilot:** help users find and summarize company knowledge, draft or transform work, and assist with bounded workflows while respecting the user's data permissions.
- **Research and knowledge assistant:** search authorized documents or sources, synthesize with citations and dates, distinguish evidence from inference, and make gaps or disagreement visible.
- **Search and discovery assistant:** translate natural-language intent into filters and explain recommendations without hiding the underlying results or criteria.
- **Content and creative assistant:** help create or revise text, plans, images, or other requested formats within actual product capabilities; expose editable output and relevant constraints.
- **Workflow or agent assistant:** use tools only for defined tasks, state what it intends to do, ask confirmation before consequential or external actions, report tool failures, and preserve an audit trail where appropriate.
- **Document, image, audio, or video assistant:** clearly communicate supported formats, processing status, extraction limitations, and accessible text alternatives. Do not imply a modality works unless it is implemented and tested.

### Cooperative interaction and response quality

- Make the assistant collaborative: accept follow-up questions, retain only appropriate conversation context, invite correction, and help users refine a vague request without forcing a long questionnaire.
- Present source-grounded answers with clickable citations when connected sources are available. Show the source title and useful date/context; never fabricate citations. If no trusted source is available or confidence is inadequate, say so, ask a focused question, or offer a safe next step rather than inventing facts.
- Support answer formats that fit the task—concise response, steps, comparison, checklist, table, lesson, draft, or structured data—without promising unsupported modalities or overwhelming the user.
- For education, distinguish explanation, hints, worked examples, practice, and feedback. For business, respect workspace permissions, separate sourced facts from generated suggestions, and avoid unauthorized disclosure.
- Include useful answer feedback and correction paths. Make it easy to retry, stop generation, copy or edit an answer, inspect sources, and reach a human when the use case needs escalation.

### AI knowledge, data, and system design

- Prefer retrieval from an identified, authorized knowledge base for organization-specific FAQs and business/education knowledge. Preserve source permissions, attribute retrieved material, communicate freshness, and define an update/indexing path.
- Use live web search only when explicitly available and appropriate; distinguish retrieved current information from model knowledge and identify sources. If search is unavailable, state that limitation.
- Keep secrets and model/API credentials on a trusted server, not in browser code. Enforce authentication and authorization on the server for every retrieved record and tool action; never treat prompt instructions as access control.
- Minimize collection and retention of prompts, documents, and chat history. Explain relevant data handling, provide controls for history or deletion where applicable, and protect sensitive uploads and logs.
- Validate model output and tool arguments before use. Add rate/error handling, timeouts, safe fallbacks, and human confirmation for consequential actions; surface errors instead of fabricating successful completion.
- Evaluate representative tasks for groundedness, citation correctness, refusal/uncertainty behavior, privacy boundaries, tool success/failure, latency, and harmful or misleading output. Do not market an AI as comprehensive or error-free based on a few happy-path tests.

### AI interface states and accessibility

- Design the full lifecycle: welcome/FAQ suggestions, input and attachments, submitting, streaming, stop, completed answer, sources, follow-up, empty/no-match, refusal, timeout/offline, tool failure, and human handoff. Keep the existing non-AI help route visible.
- Use a keyboard-operable conversation, persistent visible focus, accessible labels, sensible announcement of new responses without interrupting screen-reader users, and readable streaming behavior. Keep the transcript navigable and provide a way to pause or stop motion/streaming.
- Show when content is generated, when sources were used, and whether an action is pending or completed. Never make a speculative response appear as a verified system result.
- Let users distinguish their messages, assistant responses, citations, and system notices through semantics as well as color. Test long answers, narrow screens, zoom, keyboard-only navigation, and reduced motion.

## Cross-cutting quality standards

- **Usability:** Make system status visible; use familiar language; keep navigation and controls consistent; prevent avoidable errors; give users control and recovery; and make help available for complex tasks.
- **Accessibility:** Use WCAG 2.2 AA as a practical target for new work unless the user or applicable requirements specify otherwise. Check semantic structure, keyboard operation and focus, contrast, text resizing, target size, labels, error identification, alternatives for media, and reduced motion. Do not claim conformance without appropriate evaluation.
- **Responsive behavior:** Test content and interactions at narrow, medium, and wide viewports, including zoom/text scaling where possible. Reflow content instead of hiding important functions or shrinking desktop layouts until they fit.
- **Performance and stability:** Right-size and compress media, avoid unnecessary script and font loading, prevent layout shifts, and measure Core Web Vitals when the project and environment permit. Do not claim field performance from a local visual inspection.
- **Trust, privacy, and safety:** Explain consequential actions and data collection; request only needed data; show costs, policies, and important limitations before commitment; and avoid fabricated reviews, claims, credentials, or outcomes.
- **Commerce delivery and location:** Treat delivery addresses as sensitive personal data. Ask permission before using device location, offer manual entry, validate addresses and delivery coverage, show the full delivery cost and realistic ETA before purchase, and let buyers edit/correct details where operationally possible. Restrict address access to the buyer and authorized staff/vendors fulfilling that order. Do not display an exact live route, location, or tracking status unless a real carrier/location integration supplies it and the user is authorized to see it; provide accessible status text and a support path if tracking is unavailable.
- **Content and visual craft:** Use a coherent art direction with relevant, legally usable visual assets. Prioritize readable hierarchy, accurate copy, and meaningful imagery over decoration. Ensure that visual polish does not impair clarity or function.
- **Risk-sensitive domains:** For regulated, sensitive, financial, healthcare, child-directed, or public-service experiences, identify jurisdiction and policy constraints when they affect implementation. Do not invent legal compliance; surface uncertainty and seek the user's direction or authoritative requirements when needed.

## Project-aware implementation

- Inspect the relevant pages, shared styles, components, assets, and scripts before editing. Reuse existing design tokens and components when appropriate, and scope changes to avoid regressions elsewhere.
- Follow the repository's existing framework, language, file organization, package manager, and build/test conventions. Do not assume a particular stack or introduce a new one without a clear need.
- Preserve existing navigation, authentication, data, and other product flows. Load only the code and assets the page needs.
- Prefer existing project assets and installed tools. Avoid adding dependencies, build infrastructure, or broad refactors for a focused website request.

## Quality bar

Before finishing, confirm:

- The page has a distinctive, coherent visual direction and complete content hierarchy.
- Graphics are intentional, available, relevant, and accessible.
- Primary actions work, and existing product flows remain intact.
- Layout adapts cleanly across mobile and desktop.
- Keyboard access, focus, contrast, labels, and reduced-motion behavior have been considered.
- Relevant verification was performed and results are reported accurately.

### Direction example

**Weak:** “Make it modern with a purple gradient, a hero, and some cards.”

**Strong:** “Build a booking site for a neighborhood salon. Make services, durations, prices, staff, and live appointment availability easy to compare; provide a clear mobile-first booking path with transparent cancellation terms and a reliable confirmation state. Use warm editorial photography and a distinct visual system that fits the salon rather than a generic SaaS template. Preserve the existing stack and verify the booking flow and responsive layouts.”

## Research references

Use these as foundational guidance, not substitutes for project-specific research or testing:

- [W3C: Web Content Accessibility Guidelines (WCAG) overview](https://www.w3.org/WAI/standards-guidelines/wcag/) — principles and success criteria for accessible web content.
- [Nielsen Norman Group: 10 Usability Heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/) — broad interaction-design heuristics, including feedback, user control, error prevention, and recovery.
- [web.dev: Web Vitals](https://web.dev/articles/vitals) — user-centered measures for loading, interactivity, and visual stability.
- [GOV.UK Design System: Patterns](https://design-system.service.gov.uk/patterns/) — task-focused patterns with guidance on adapting them to context.
- [Wix: Common types of websites](https://www.wix.com/blog/types-of-websites) — a broad industry taxonomy, useful for category discovery rather than as an implementation standard.
- [OpenAI: Agents](https://developers.openai.com/api/docs/guides/agents) and [File search](https://developers.openai.com/api/docs/guides/tools-file-search) — examples of agent orchestration choices and retrieval from an authorized knowledge base.
- [Anthropic: Building effective agents](https://www.anthropic.com/research/building-effective-agents) — guidance to start with the simplest adequate workflow and add agentic complexity when justified.
- [VS Code: Agent Skills](https://code.visualstudio.com/docs/agent-customization/agent-skills) — skill discovery and project/personal skill locations.
