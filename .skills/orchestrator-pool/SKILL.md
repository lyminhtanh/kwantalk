---
name: orchestrator-pool
description: Vận hành một phiên orchestrator điều phối nhiều subagent song song trên một repo bất kỳ: giữ pool tối thiểu 3 phiên, mỗi việc một worktree riêng, chèn phiên PO khách ảo theo nhịp, merge khi test bắt buộc xanh, và dọn worktree. Dùng khi người dùng giao một đợt việc lớn nhiều hạng mục độc lập hoặc bảo "không dừng", "giữ pool 3 agents".
---

# Orchestrator Pool

Cách một phiên chính điều phối nhiều subagent song song cho một đợt việc lớn trên một repo. Áp dụng cho mọi dự án có git remote và CI theo PR.

## Hỏi nhu cầu lần đầu

Khi skill này được gọi lần đầu trong một phiên hay dự án mà chưa có cấu hình đã lưu, hỏi người dùng các mong muốn vận hành trước khi bắt đầu, mỗi câu một lựa chọn rõ ràng:

1. **Tự động R&D**: có tự mở phiên PO/R&D mới khi hàng việc cạn không, hay chỉ làm việc đã giao?
2. **Giới hạn thời gian**: chạy tới khi xong, hay trần giờ cụ thể (ví dụ 10 giờ) rồi báo cáo cuối?
3. **Model cho subagent**: mặc định cùng model với orchestrator, hay một model cố định khác cho mọi subagent? (Luôn truyền tường minh qua tham số `model`.)
4. **Sàn pool**: giữ tối thiểu bao nhiêu phiên chạy song song (mặc định 3)?
5. **Nhịp khách ảo**: bật các nhịp novice / cross-platform / long-term user không, và nhịp bao nhiêu phiên mỗi nhịp?
6. **Chính sách merge**: merge ngay khi check bắt buộc xanh, hay chờ đủ mọi check kể cả deploy?
7. **Loại người dùng cuối** (chọn nhiều): novice mới dùng, người dùng lâu năm/master, người già, người chuyển từ nền tảng khác, hay nhóm riêng của dự án? Mỗi loại đã chọn thành một góc nhìn PO riêng trong các vòng khách ảo.

Nếu người dùng đã nói rõ một mục nào trong yêu cầu ban đầu (ví dụ "giới hạn 10 giờ", "dùng chung model với tôi") thì dùng ngay mục đó, không hỏi lại. Câu trả lời được lưu thành mặc định cho các lần gọi sau trong cùng dự án/phiên.

## Nguyên tắc cốt lõi

1. **Mình làm việc khó và điều phối, subagent làm phần việc đã rõ.** Việc một phiên làm nhanh hơn thì tự làm (đọc code, sửa nhỏ, merge). Giao subagent khi việc tách được thành 2+ phần độc lập, khi cần luồng đọc dài, hoặc cần review độc lập.
2. **Mỗi việc một worktree riêng, một branch riêng.** Tạo worktree dưới thư mục được phép spawn của môi trường, branch `feat/...` hoặc `fix/...` từ nhánh gốc mới nhất. Không bao giờ làm việc của hai phiên trên cùng một cây thư mục. Nhiều phiên cùng repo là bình thường — xung đột giải ở lúc merge, không phải lý do để tuần tự hoá.
3. **Model tường minh.** Mọi spawn đều truyền model của phiên chính qua tham số `model`. Bỏ sót model là lỗi đã xảy ra thật (subagent chạy model mặc định, bị giết). Kiểm tra receipt: model trong kết quả phải đúng model đã giao.
4. **Brief tự chứa.** Mỗi task ghi: mục tiêu, worktree/branch, nguồn quyết định (file kết quả PO trước), việc cấm làm, cách kiểm chứng, điều kiện dừng. Subagent không có ngữ cảnh phiên chính.
5. **Không spawn lồng nhau.** Cấm subagent tự spawn subagent con. Một phiên con chết vì spawn lồng đã xảy ra nhiều lần.
6. **Dev server theo worktree phải có trần RAM cứng.** Nhiều phiên cùng kiểm tra app local là hợp lệ, nhưng `next dev` không trần phình không nhả (đo thật: 12,7 GB sau 3 giờ; biên dịch lần đầu một route nặng vượt cả trần 6 GB). `--max-old-space-size` không chặn được phần native của Turbopack. Bắt buộc: khởi động qua launcher có trần cgroup (mẫu Kwanmind: `/home/lmt/.kiro/crew/workspace/dev-bounded.sh <worktree> <cổng> <MemoryMax>`, dừng bằng `systemctl --user stop nextdev-<cổng>`), tối đa 2 dev server chạy cùng lúc, tắt ngay sau khi kiểm tra xong. Đếm trần theo số server sống, không theo số agent đang chạy — session cũ nằm lại (tiến trình `opencode acp` sống 8–11 giờ, `next-server` mồ côi PPID 1 sống 6 giờ) mới là nguồn ăn RAM chính.

## Giữ pool sống

- **Sàn 3 phiên chạy** mỗi khi còn việc trong hàng. Đếm bằng spawn_list mỗi vòng canh; dưới 3 thì giao ngay việc kế tiếp.
- Khi một phiên xong: đọc kết quả thật trên đĩa, xác minh bằng công cụ của forge/CI trước khi báo, rồi lấp chỗ trống bằng việc kế tiếp trong hàng, hoặc một phiên PO mới nếu hàng tạm cạn.
- Hàng cạn không có nghĩa là dừng nếu nhịp khách (bên dưới) tới hạn. Chỉ dừng khi hàng cạn thật, không còn nhịp khách tới hạn, và đã báo cáo cuối.

## Phiên PO khách ảo (ba nhịp song song, không thay thế nhau)

1. **Novice mỗi 3 phiên xong**: agent không rành kỹ thuật đi từng màn bằng lời thường, chốt tối đa 5 điểm còn lẫn nặng nhất.
2. **Cross-platform mỗi 4 phiên xong**: khách quen các nền tảng cùng loại (app học, nghe nhạc, ghi chú…) đối chiếu thói quen từ nền tảng khác.
3. **Long-term user định kỳ xen kẽ**: khách dùng app nhiều năm, dữ liệu lớn, thói quen tay đã quen — soi dữ liệu chất đống, chậm theo năm, và xáo trộn thói quen tay.

Mỗi nhịp độc lập: đủ 3 phiên xong thì thêm novice, đủ 4 thì thêm cross-platform, long-term xen khi cần lấp pool hoặc sau một vòng khách chính. Kết quả PO phải thành việc trong hàng, không để nằm ở chat.

## Quy trình một việc, từ PO tới merge

1. **PO đọc code thật trước** (read-only): đối chiếu từng yêu cầu với code hiện tại, bác phần đã có, chốt bảng quyết định kèm `file:dòng`.
2. **Implementer** làm trên worktree riêng, kèm ghi chép quyết định (ADR hoặc định dạng tương đương của dự án) trong cùng PR. UI bắt buộc qua design token của dự án nếu có, cấm giá trị màu/kích thước cứng trong component.
3. **Merge khi các check bắt buộc xanh** (thường là job test), không đợi job deploy/phụ không bắt buộc. Chạy lại job đỏ do flake thì phân biệt rõ flake với lỗi thật bằng log.
4. **Conflict là việc thường**: cập nhật branch lên nhánh gốc mới nhất, giải conflict giữ cả hai phía nếu cùng chạm một file, chạy lại test liên quan rồi merge. Chuyển lỗi cụ thể (tên test, dòng assert, run id) cho phiên đang làm bằng steer, không tự sửa trong phiên chính nếu phiên đó đang chạy.

## Xử lý phiên chết

- Stall / bị giết giữa chừng: đọc worktree của nó trước (thay đổi thường đã nằm đó), rồi tiếp tục đúng phiên cũ với brief ngắn: việc dở dang cụ thể, bỏ file bẩn do build sinh tự động, kiểm chứng, commit, mở PR.
- Đừng spawn lại từ đầu khi việc đã nằm trong worktree.
- Steer dạng follow-up chỉ tới được khi phiên kia xong lượt hiện tại; phiên đang kẹt trong một lượt dài thì tiếp tục sau khi nó chết mới có tác dụng.

## Dọn dẹp worktree và đĩa

- Mỗi worktree giữ bản sao dependencies riêng (`node_modules` hoặc tương đương) — hàng chục worktree ăn hàng chục GB. Đây là lỗi vận hành lặp lại, không phải chuyện nhỏ.
- Dọn ngay khi PR merge: `worktree remove` đúng thư mục đó.
- Dọn tổng khi đĩa cao: chỉ xoá worktree có branch đã merge (kiểm bằng `git cherry` toàn dấu `-` cho squash merge, hoặc PR đã MERGED trên forge) và cây sạch, hoặc chỉ bẩn các file sinh tự động. Bỏ qua worktree đang chạy và chỗ đọc dùng chung cho PO.
- Kiểm tra bằng `git worktree list` + `df -h` trên thư mục gốc của repo.
- Dọn RAM cùng đợt dọn đĩa: liệt kê `nextdev-*` units và mọi `next-server` (kể cả mồ côi PPID 1), dừng hết unit không còn phiên nào dùng; RAM trống thật (`free` cột available) dưới ~4 GB trên máy 32 GB là phải dọn trước khi spawn thêm.

## Lỗi lặp lại cần tránh

- **Báo trạng thái từ trí nhớ**: luôn đọc live bằng công cụ của forge/CI trong chính lượt đó trước khi báo PR/CI.
- **Chờ dài một lần**: không chặn turn bằng một lần chờ dài; dùng vòng canh ngắn rồi merge ngay khi check bắt buộc xanh.
- **Đẩy một việc**: một phiên con ôm nhiều việc không liên quan sẽ chết giữa chừng và khó cứu. Tách việc theo bề mặt file chạm vào.
- **Test bom giờ**: test hẹn mốc theo `now + X giờ` sẽ đỏ khi vượt nửa đêm theo múi giờ máy chạy. Dùng giờ cố định trong ngày.
- **Dev server không trần**: brief không ghi trần RAM/phải tắt sau khi kiểm tra thì subagent mặc định bật `next dev` trần và để chạy qua đêm. RAM critical dù <10 agent đang chạy là triệu chứng điển hình (đếm agent đang chạy thay vì tiến trình còn sống). Xem nguyên tắc 6.
- **Layer điều khiển treo**: khi spawn liên tục timeout, đó là tầng điều phối của môi trường treo, không phải lỗi repo. Lệnh restart của chính nền tảng thường bị policy chặn từ trong phiên — người dùng phải tự chạy lệnh reset đó ở terminal của họ. Việc đã merge an toàn trên remote nên không mất gì.

## Báo cáo cho người dùng

- Ngắn, đúng trạng thái đã kiểm chứng, mỗi tin một việc rõ ràng.
- Khi một phiên xong: nêu PR (link đầy đủ), ghi chép quyết định kèm theo, và một dòng thay đổi người dùng thấy được. Không lặp lại tin đã báo khi completion event đến muộn.
- Cuối đợt: bảng tổng hợp theo cụm việc, lỗi thật đã bắt được, và việc còn treo (kèm lý do treo cụ thể).
