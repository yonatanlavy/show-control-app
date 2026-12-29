import Foundation
let sounds = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true); let out = URL(fileURLWithPath: CommandLine.arguments[2], isDirectory: true)
var text = try String(contentsOf: URL(fileURLWithPath: CommandLine.arguments[3]), encoding: .utf8)
for name in try FileManager.default.contentsOfDirectory(atPath: sounds.path) { text = text.replacingOccurrences(of: "{\(name)}", with: sounds.appendingPathComponent(name).absoluteString) }
let cases = try JSONSerialization.jsonObject(with: Data(text.utf8)) as! [[String: Any]]
var log = ""
func approved(_ uri: String) throws -> URL { URL(string: uri)! }
MixRenderer.release()
for item in cases {
  let name = item["name"] as! String; var request = item["request"] as! [String: Any]
  if name == "long" { MixRenderer.release() }
  request["jobId"] = name; request["outputUri"] = out.appendingPathComponent("\(name).wav").absoluteString
  let began = Date(); let made = try MixRenderer.render(String(data: JSONSerialization.data(withJSONObject: request), encoding: .utf8)!, approved: approved)
  log += "\(name): \(Int(Date().timeIntervalSince(began) * 1_000)) ms, \(made)\n"
}
// Called off in the middle: it stops soon, says so and leaves no file.
MixRenderer.release()
var request = cases.first { $0["name"] as? String == "long" }!["request"] as! [String: Any]; let gone = out.appendingPathComponent("gone.wav"); request["jobId"] = "gone"; request["outputUri"] = gone.absoluteString
let body = String(data: try JSONSerialization.data(withJSONObject: request), encoding: .utf8)!
DispatchQueue.global().asyncAfter(deadline: .now() + 0.2) { MixRenderer.cancel("gone") }
let began = Date()
do { _ = try MixRenderer.render(body, approved: approved); log += "FAIL cancel: it finished\n" } catch { log += "cancel: \(error.localizedDescription) after \(Int(Date().timeIntervalSince(began) * 1_000)) ms, file left: \(FileManager.default.fileExists(atPath: gone.path))\n" }
MixRenderer.release()
try log.write(to: out.appendingPathComponent("log.txt"), atomically: true, encoding: .utf8)
