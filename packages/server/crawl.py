import asyncio
import sys
from crawl4ai import *

async def main():
    if len(sys.argv) < 2:
        print("Usage: python crawl.py <url>")
        sys.exit(1)
        
    url = sys.argv[1]
    async with AsyncWebCrawler() as crawler:
        result = await crawler.arun(
            url=url,
            magic=True,
            # We can optionally add magical=True for better text extraction if supported
        )
        
        # Try to extract the most relevant text using fit_markdown first
        md = getattr(result, 'fit_markdown', None)
        if not md:
            md = getattr(result, 'markdown', '')
            
        if md:
            # Also truncate node stdout to a safe size just in case
            print(md[:8000])
        else:
            print("No content found")

if __name__ == "__main__":
    asyncio.run(main())
