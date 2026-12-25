/** Adds a button to every piece of code that copies it. The pages work without this file. */
if (navigator.clipboard)
  for (const block of document.querySelectorAll('.code')) {
    const bar = document.createElement('div');
    bar.className = 'copy';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Copy';
    // What it says after a press is read out.
    button.setAttribute('aria-live', 'polite');
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(block.querySelector('pre').textContent);
        button.textContent = 'Copied';
      } catch {
        button.textContent = 'Not allowed';
      }
      setTimeout(() => {
        button.textContent = 'Copy';
      }, 2000);
    });
    bar.append(button);
    block.prepend(bar);
  }
