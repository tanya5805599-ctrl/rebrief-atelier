"""Explicit optional model download; never called by server startup."""
import argparse
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description='为本地向量检索下载中文 Embedding 模型')
    parser.add_argument('--output', default='models/bge-small-zh-v1.5')
    args = parser.parse_args()
    try:
        from sentence_transformers import SentenceTransformer
    except ImportError:
        raise SystemExit('请先运行 python3 -m pip install -r requirements-rag.txt')
    output = Path(args.output).resolve()
    print('正在下载 BAAI/bge-small-zh-v1.5；完成后服务器可使用本地文件。', flush=True)
    model = SentenceTransformer('BAAI/bge-small-zh-v1.5', device='cpu', trust_remote_code=False)
    model.save(str(output))
    print('模型已保存至：' + str(output))
    print('启动前将 REBRIEF_EMBEDDING_MODEL 设为这个完整目录。')


if __name__ == '__main__':
    main()
