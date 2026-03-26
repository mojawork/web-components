import { Component, Prop, h } from '@stencil/core';

@Component({
  tag: 'mwork-banner',
  styleUrl: 'banner.css',
  shadow: true,
})
export class Banner {
  /**
   * The text to display
   */
  @Prop() text: string = 'moja.work';

  /**
   * The font size (e.g. '20px', '2rem')
   */
  @Prop() fontSize: string = '16px';

  /**
   * The speed in seconds for one cycle (e.g. '10s')
   */
  @Prop() speed: string = '10s';

  /**
   * The text color
   */
  @Prop() color: string = 'black';

  /**
   * The background color
   */
  @Prop() backgroundColor: string = 'transparent';

  render() {
    const containerStyle = {
      backgroundColor: this.backgroundColor,
      fontSize: this.fontSize,
      color: this.color,
    };

    const contentStyle = {
      animationDuration: this.speed,
    };

    return (
      <div class="marquee-container" style={containerStyle}>
        <div class="marquee-content" style={contentStyle}>
          {this.text}
        </div>
      </div>
    );
  }
}
