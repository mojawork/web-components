import { render, h, describe, it, expect } from '@stencil/vitest';

describe('mwork-banner', () => {
  it('renders with default values', async () => {
    const { root } = await render(<mwork-banner></mwork-banner>);
    await expect(root).toEqualHtml(`
      <mwork-banner class="hydrated">
        <mock:shadow-root>
          <div class="marquee-container" style="background-color: transparent; font-size: 16px; color: black;">
            <div class="marquee-content" style="animation-duration: 10s;">
              Standard Lauftext
            </div>
          </div>
        </mock:shadow-root>
      </mwork-banner>
    `);
  });

  it('renders with custom values', async () => {
    const { root } = await render(
      <mwork-banner text="Hallo Welt" fontSize="24px" speed="5s" color="red" backgroundColor="yellow"></mwork-banner>,
    );
    await expect(root).toEqualHtml(`
      <mwork-banner class="hydrated">
        <mock:shadow-root>
          <div class="marquee-container" style="background-color: yellow; font-size: 24px; color: red;">
            <div class="marquee-content" style="animation-duration: 5s;">
              Hallo Welt
            </div>
          </div>
        </mock:shadow-root>
      </mwork-banner>
    `);
  });
});
