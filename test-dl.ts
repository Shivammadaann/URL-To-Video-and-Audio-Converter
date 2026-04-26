import youtubedl from "youtube-dl-exec";

async function test() {
  try {
    const rawOutput = await youtubedl.exec("https://www.youtube.com/watch?v=QaGV21QFEWY", {
      dumpSingleJson: true,
      cookies: 'cookies.txt',
      jsRuntimes: 'node',
    });
    const parsed = JSON.parse(rawOutput.stdout);
    console.log(parsed.formats.map((f: any) => f.format).filter((f: any) => !f.includes('storyboard')));
  } catch (err: any) {
    console.error("ERROR:");
    console.error(err.stderr || err.message);
  }
}
test();
