type ShareOptions = {
  message?: string;
  url?: string;
  title?: string;
};

const Share = {
  async open(options: ShareOptions): Promise<{ success: boolean }> {
    const text = [options.title, options.message, options.url].filter(Boolean).join('\n');
    if (typeof navigator !== 'undefined' && navigator.share) {
      await navigator.share({ title: options.title, text: options.message, url: options.url });
      return { success: true };
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard && text) {
      await navigator.clipboard.writeText(text);
      return { success: true };
    }
    throw new Error('Sharing is not supported in this browser.');
  },
};

export default Share;
