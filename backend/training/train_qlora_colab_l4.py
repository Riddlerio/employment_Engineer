"""
Unsloth 4-bit QLoRA fine-tuning script tuned for Google Colab L4 (24GB VRAM).
Default base model: unsloth/Qwen3-8B-unsloth-bnb-4bit (swappable via --model).

Colab L4 Quickstart:
  !pip install -q "unsloth[colab-new]" trl datasets accelerate bitsandbytes
  !python train_qlora_colab_l4.py --dataset sft_coach_dataset.jsonl --export-gguf
"""

import argparse
from pathlib import Path


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="HOTFIX TYCOON Socratic Coach QLoRA Trainer (Colab L4)")
    parser.add_argument(
        "--model",
        default="unsloth/Qwen2.5-Coder-7B-Instruct-bnb-4bit",
        help="Base 4-bit model ID (default: Qwen2.5-Coder-7B-Instruct; swappable with Qwen3-8B etc.)",
    )
    parser.add_argument("--dataset", default="sft_coach_dataset.jsonl")
    parser.add_argument("--output-dir", default="outputs/hotfix_coach_qlora")
    parser.add_argument("--epochs", type=int, default=3)
    parser.add_argument("--lr", type=float, default=1.5e-4)
    parser.add_argument("--rank", type=int, default=16)
    parser.add_argument("--batch-size", type=int, default=2)
    parser.add_argument("--max-seq-len", type=int, default=2048)
    parser.add_argument("--export-gguf", action="store_true", help="Export q4_k_m GGUF for Ollama")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    from datasets import load_dataset
    from trl import SFTConfig, SFTTrainer
    from unsloth import FastLanguageModel, is_bfloat16_supported

    model, tokenizer = FastLanguageModel.from_pretrained(
        model_name=args.model,
        max_seq_length=args.max_seq_len,
        dtype=None,
        load_in_4bit=True,
    )

    model = FastLanguageModel.get_peft_model(
        model,
        r=args.rank,
        target_modules=[
            "q_proj", "k_proj", "v_proj", "o_proj",
            "gate_proj", "up_proj", "down_proj",
        ],
        lora_alpha=args.rank * 2,
        lora_dropout=0.0,
        bias="none",
        use_gradient_checkpointing="unsloth",
        random_state=42,
    )

    dataset = load_dataset("json", data_files=args.dataset, split="train")

    def format_chat(example: dict) -> dict:
        text = tokenizer.apply_chat_template(
            example["messages"],
            tokenize=False,
            add_generation_prompt=False,
        )
        return {"text": text}

    dataset = dataset.map(format_chat)

    trainer = SFTTrainer(
        model=model,
        tokenizer=tokenizer,
        train_dataset=dataset,
        dataset_text_field="text",
        max_seq_length=args.max_seq_len,
        args=SFTConfig(
            output_dir=args.output_dir,
            num_train_epochs=args.epochs,
            per_device_train_batch_size=args.batch_size,   # 2x4=8 effective batch: safe on both T4(16GB) & L4(24GB)
            gradient_accumulation_steps=max(1, 8 // args.batch_size),
            learning_rate=args.lr,
            warmup_ratio=0.06,
            lr_scheduler_type="cosine",
            logging_steps=5,
            fp16=not is_bfloat16_supported(),
            bf16=is_bfloat16_supported(),    # Native bfloat16 on Colab L4
            optim="adamw_8bit",
            save_strategy="epoch",
            seed=42,
        ),
    )

    trainer.train()
    model.save_pretrained(args.output_dir)
    tokenizer.save_pretrained(args.output_dir)
    print(f"Saved QLoRA adapter -> {args.output_dir}")

    if args.export_gguf:
        gguf_dir = f"{args.output_dir}_gguf"
        model.save_pretrained_gguf(gguf_dir, tokenizer, quantization_method="q4_k_m")
        modelfile = Path(gguf_dir) / "Modelfile"
        modelfile.write_text(
            "FROM ./unsloth.Q4_K_M.gguf\n"
            "PARAMETER temperature 0.2\n"
            "PARAMETER num_predict 380\n",
            encoding="utf-8",
        )
        print(f"Exported GGUF + Ollama Modelfile -> {gguf_dir}")
        print("Next: ollama create hotfix-coach -f Modelfile")


if __name__ == "__main__":
    main()
