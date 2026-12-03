/* Runs inside the sandboxed preview. fetch('data.json') is bridged to the folder. */

console.log('示例页面已加载', { viewer: 'html', file: 'pages/app.js' });
console.info('相对路径的图片和 CSS 都已映射到当前文件夹。');
console.warn('这条是普通警告，用来演示控制台筛选。');

document.getElementById('load').addEventListener('click', async function () {
  var out = document.getElementById('out');
  out.textContent = '读取中…';
  try {
    var response = await fetch('data.json');
    var data = await response.json();
    out.textContent = JSON.stringify(data, null, 2);
    console.log('data.json 读取成功', data.items);
  } catch (err) {
    out.textContent = '读取失败：' + err.message;
    console.error('data.json 读取失败', err);
  }
});

document.getElementById('boom').addEventListener('click', function () {
  throw new Error('这是一个故意抛出的错误');
});
